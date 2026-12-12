// Licensed to the Apache Software Foundation (ASF) under one
// or more contributor license agreements. See the NOTICE file
// distributed with this work for additional information
// regarding copyright ownership. The ASF licenses this file
// to you under the Apache License, Version 2.0 (the
// "License"); you may not use this file except in compliance
// with the License. You may obtain a copy of the License at
//
//   http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing,
// software distributed under the License is distributed on an
// "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
// KIND, either express or implied. See the License for the
// specific language governing permissions and limitations
// under the License.

import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import '../structure/io/graph_binary/graph_binary_reader.dart';
import '../structure/io/graph_binary/graph_binary_writer.dart';
import 'http_request.dart';
import 'http_sender.dart';
import 'options_validation.dart';
import 'request_message.dart';
import 'response_error.dart';
import 'result_set.dart';

// ---------------------------------------------------------------------------
// SslOptions
// ---------------------------------------------------------------------------

/// TLS/SSL configuration for a [Connection].
///
/// Pass bytes (in-memory PEM) or a file path for each credential, not both.
/// A client certificate needs a private key and the other way round,
/// [privateKeyPassword] needs a private key, and
/// [skipCertificateVerification] cannot be combined with trusted
/// certificates. A connection given settings that break these rules throws an
/// [ArgumentError] naming the fields.
///
/// ```dart
/// // Self-signed server cert — skip verification (dev only!)
/// SslOptions(skipCertificateVerification: true)
///
/// // Trust a private CA
/// SslOptions(trustedCertificates: File('ca.pem').readAsBytesSync())
///
/// // Mutual TLS
/// SslOptions(
///   clientCertificate: File('client.pem').readAsBytesSync(),
///   privateKey:        File('client.key').readAsBytesSync(),
///   privateKeyPassword: 'secret',
/// )
/// ```
class SslOptions {
  /// Skip TLS certificate verification entirely.  **For testing only.**
  final bool skipCertificateVerification;

  /// PEM-encoded trusted CA certificate(s) — bytes.
  final Uint8List? trustedCertificates;

  /// Path to PEM-encoded trusted CA certificate(s) file.
  final String? trustedCertificatesPath;

  /// PEM-encoded client certificate chain (bytes) — for mutual TLS.
  final Uint8List? clientCertificate;

  /// Path to PEM-encoded client certificate chain file.
  final String? clientCertificatePath;

  /// PEM-encoded private key (bytes) — for mutual TLS.
  final Uint8List? privateKey;

  /// Path to PEM-encoded private key file.
  final String? privateKeyPath;

  /// Password for the private key (if encrypted).
  final String? privateKeyPassword;

  const SslOptions({
    this.skipCertificateVerification = false,
    this.trustedCertificates,
    this.trustedCertificatesPath,
    this.clientCertificate,
    this.clientCertificatePath,
    this.privateKey,
    this.privateKeyPath,
    this.privateKeyPassword,
  });
}

class ConnectionOptions {
  final bool enableUserAgentOnConnect;
  final Map<String, String> headers;
  final String traversalSource;

  /// Authenticates each request, for example `Auth.basic` or `Auth.sigv4`.
  /// It runs after [interceptors], so it sees their changes.
  final RequestInterceptor? auth;

  /// Run in list order on every request before [auth] and the send.
  final List<RequestInterceptor> interceptors;

  /// Time allowed to open a TCP connection, including the TLS handshake.
  final Duration connectTimeout;

  /// Longest time to wait for the next bytes of a response, or null for no
  /// limit.
  final Duration? readTimeout;

  /// Time an unused pooled connection stays open.
  final Duration idleTimeout;

  /// Most connections open to one host at a time.
  final int maxConnections;
  final SslOptions? ssl;

  const ConnectionOptions({
    this.enableUserAgentOnConnect = true,
    this.headers = const {},
    this.traversalSource = 'g',
    this.auth,
    this.interceptors = const [],
    this.connectTimeout = const Duration(seconds: 5),
    this.readTimeout,
    this.idleTimeout = const Duration(seconds: 180),
    this.maxConnections = 128,
    this.ssl,
  });

  ConnectionOptions copyWith({
    bool? enableUserAgentOnConnect,
    Map<String, String>? headers,
    String? traversalSource,
    RequestInterceptor? auth,
    List<RequestInterceptor>? interceptors,
    Duration? connectTimeout,
    Duration? readTimeout,
    Duration? idleTimeout,
    int? maxConnections,
    SslOptions? ssl,
  }) => ConnectionOptions(
    enableUserAgentOnConnect:
        enableUserAgentOnConnect ?? this.enableUserAgentOnConnect,
    headers: headers ?? this.headers,
    traversalSource: traversalSource ?? this.traversalSource,
    auth: auth ?? this.auth,
    interceptors: interceptors ?? this.interceptors,
    connectTimeout: connectTimeout ?? this.connectTimeout,
    readTimeout: readTimeout ?? this.readTimeout,
    idleTimeout: idleTimeout ?? this.idleTimeout,
    maxConnections: maxConnections ?? this.maxConnections,
    ssl: ssl ?? this.ssl,
  );
}

class _RawResponse {
  final int statusCode;
  final String? contentType;
  final String? transactionId;
  final Uint8List bodyBytes;
  const _RawResponse(
    this.statusCode,
    this.contentType,
    this.transactionId,
    this.bodyBytes,
  );
}

class Connection {
  static const String transactionIdHeader = 'X-Transaction-Id';
  static const String _transactionIdHeaderLower = 'x-transaction-id';

  final String url;
  final Uri _uri;
  final ConnectionOptions options;
  final GraphBinaryReader _reader;
  final GraphBinaryWriter _writer;
  final HttpSender _sender;

  bool isOpen = true;

  /// Throws an [ArgumentError] naming the field when [url] is not an absolute
  /// `http` or `https` URI with a host and no fragment, or when [options]
  /// holds an invalid setting.
  Connection(this.url, [ConnectionOptions? options])
    : _uri = validateConnectionUrl(url),
      options = _validated(options ?? const ConnectionOptions()),
      _reader = GraphBinaryReader(),
      _writer = GraphBinaryWriter(),
      _sender = _newSender(options ?? const ConnectionOptions());

  static HttpSender _newSender(ConnectionOptions options) => HttpSender(
    connectTimeout: options.connectTimeout,
    readTimeout: options.readTimeout,
    idleTimeout: options.idleTimeout,
    maxConnections: options.maxConnections,
    ssl: options.ssl,
  );

  static ConnectionOptions _validated(ConnectionOptions options) {
    validateConnectionOptions(options);
    return options;
  }

  Future<void> open() async {}

  Future<ResultSet<dynamic>> submit(RequestMessage request) async {
    final response = await _makeHttpRequest(request);
    return _handleResponse(response);
  }

  Stream<dynamic> stream(RequestMessage request) async* {
    final response = await _makeHttpRequest(request);
    yield* _streamResponse(response);
  }

  // Builds the request, runs the interceptors and then auth, checking the
  // request after each, and sends it. A failed check sends nothing.
  Future<_RawResponse> _makeHttpRequest(RequestMessage message) async {
    if (!isOpen) throw StateError('Connection to $url is closed');
    final reqHeaders = <String, String>{
      'content-type': _writer.mimeType,
      'accept': _reader.mimeType,
    };
    if (options.enableUserAgentOnConnect) {
      reqHeaders['x-gremlin-useragent'] = _userAgent();
    }
    final request = HttpRequest('POST', _uri, reqHeaders, message);
    request.headers.addAll(options.headers);
    if (message.transactionId != null) {
      request.headers[_transactionIdHeaderLower] = message.transactionId!;
    }

    for (final interceptor in options.interceptors) {
      await interceptor(request);
    }
    validateHttpRequest(request);
    final auth = options.auth;
    if (auth != null) await auth(request);
    validateHttpRequest(request);
    final body = request.serializeBody();

    final response = await _sender.send(
      request.method,
      request.uri,
      request.headers,
      body,
    );
    return _RawResponse(
      response.statusCode,
      response.headers['content-type'],
      response.headers[_transactionIdHeaderLower],
      response.body,
    );
  }

  Future<ResultSet<dynamic>> _handleResponse(_RawResponse response) async {
    if (response.statusCode < 200 || response.statusCode >= 300) {
      await _throwResponseException(
        response.statusCode,
        response.contentType,
        response.bodyBytes,
        'HTTP ${response.statusCode}',
      );
    }

    if (response.bodyBytes.isEmpty) return ResultSet<dynamic>([]);

    final deserialized = await _reader.readResponse(response.bodyBytes);

    ResponseException.throwIfFailed(
      deserialized['status'] as Map<String, dynamic>?,
    );

    final result = deserialized['result'];
    final bulked = result['bulked'] as bool? ?? false;
    final data = result['data'] as List? ?? [];

    final items = bulked
        ? data.expand((item) {
            final bulk = (item['bulk'] as int?) ?? 1;
            return List.filled(bulk, item['v']);
          }).toList()
        : data;

    return ResultSet<dynamic>(items, {
      if (response.transactionId != null)
        'transactionId': response.transactionId,
    });
  }

  Stream<dynamic> _streamResponse(_RawResponse response) async* {
    if (response.statusCode < 200 || response.statusCode >= 300) {
      await _throwResponseException(
        response.statusCode,
        response.contentType,
        response.bodyBytes,
        'HTTP ${response.statusCode}',
      );
    }
    if (response.bodyBytes.isEmpty) return;
    yield* _reader.readResponseStream(Stream.value(response.bodyBytes));
  }

  Future<void> _throwResponseException(
    int statusCode,
    String? contentType,
    Uint8List body,
    String reasonPhrase,
  ) async {
    final message = 'Server returned HTTP $statusCode: $reasonPhrase';
    try {
      if (contentType != null && contentType.startsWith(_reader.mimeType)) {
        final decoded = await _reader.readResponse(body);
        final status = decoded['status'] as Map<String, dynamic>?;
        throw ResponseException(
          statusCode,
          status?['message'] as String? ?? message,
          status?['exception'] as String?,
        );
      }
      final decoded = jsonDecode(utf8.decode(body)) as Map<String, dynamic>;
      final status = decoded['status'] as Map<String, dynamic>?;
      throw ResponseException(
        statusCode,
        status?['message'] as String? ??
            decoded['message'] as String? ??
            decoded['error'] as String? ??
            message,
        null,
      );
    } catch (e) {
      if (e is ResponseException) rethrow;
      throw ResponseException(statusCode, message, null);
    }
  }

  /// Closes every HTTP connection to the server. A request in flight ends
  /// with a [ConnectionException]; a request made after this throws a
  /// [StateError].
  Future<void> close() async {
    isOpen = false;
    _sender.close();
  }

  static String _userAgent() => 'gremlin-dart/0.1.0 Dart/unknown';
}
