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

// Sends the final request bytes over HTTP. The package barrel does not export
// this file, and no other file uses the HTTP package behind it, so its types
// never reach a caller: every transport failure becomes a ConnectionException.

import 'dart:async';
import 'dart:io' as io;
import 'dart:typed_data';

import 'package:dio/dio.dart';

import 'connection.dart' show SslOptions;
import 'response_error.dart';

/// The status, headers (lower-case names, values joined by `, `) and body of
/// a response.
class HttpSenderResponse {
  final int statusCode;
  final Map<String, String> headers;
  final Uint8List body;
  const HttpSenderResponse(this.statusCode, this.headers, this.body);
}

/// Owns the HTTP client and its connection pool for one `Connection`.
class HttpSender {
  final Duration? _readTimeout;
  final Dio _dio;

  HttpSender({
    required Duration connectTimeout,
    required Duration? readTimeout,
    required Duration idleTimeout,
    required int maxConnections,
    SslOptions? ssl,
  }) : _readTimeout = readTimeout,
       _dio = Dio(
         BaseOptions(
           connectTimeout: connectTimeout,
           // Connection deals with non-2xx status codes itself.
           validateStatus: (_) => true,
         ),
       ) {
    _dio.httpClientAdapter = _TrailerTolerantAdapter(
      idleTimeout: idleTimeout,
      connectTimeout: connectTimeout,
      readTimeout: readTimeout,
      maxConnections: maxConnections,
      ssl: ssl,
    );
  }

  /// Sends [body] with [method] to [uri] with exactly [headers].
  ///
  /// Throws a [ConnectionException] when the server cannot be reached or the
  /// response cannot be read.
  Future<HttpSenderResponse> send(
    String method,
    Uri uri,
    Map<String, String> headers,
    Uint8List body,
  ) async {
    final Response<Uint8List> response;
    try {
      response = await _dio.requestUri<Uint8List>(
        uri,
        data: body,
        options: Options(
          method: method,
          headers: headers,
          responseType: ResponseType.bytes,
        ),
      );
    } on DioException catch (e) {
      throw _connectionException(uri, e);
    }
    final responseHeaders = <String, String>{};
    response.headers.forEach((name, values) {
      responseHeaders[name.toLowerCase()] = values.join(', ');
    });
    return HttpSenderResponse(
      response.statusCode ?? 0,
      responseHeaders,
      response.data ?? Uint8List(0),
    );
  }

  // The error Dio wrapped becomes the cause.
  ConnectionException _connectionException(Uri uri, DioException e) {
    Object cause = e;
    while (cause is DioException && cause.error != null) {
      cause = cause.error!;
    }
    final String message;
    if (cause is TimeoutException) {
      message =
          'no response bytes within the read timeout of '
          '${_readTimeout?.inMilliseconds} ms';
    } else {
      message = 'request failed: $cause';
    }
    return ConnectionException(uri, message, cause);
  }

  void close() => _dio.close(force: true);
}

// ---------------------------------------------------------------------------
// Custom HTTP adapter — wraps dart:io so we can tolerate the non-standard
// HTTP trailers that TinkerPop's Netty server appends after the final 0\r\n
// chunk.  Dart's built-in HTTP parser throws HttpException when it sees those
// trailer bytes; we catch it (after the body is already fully buffered) and
// fall back to manual chunked-encoding decoding when needed.
// ---------------------------------------------------------------------------
class _TrailerTolerantAdapter implements HttpClientAdapter {
  final io.HttpClient _client;
  final Duration? _readTimeout;

  _TrailerTolerantAdapter({
    required Duration idleTimeout,
    required Duration connectTimeout,
    required Duration? readTimeout,
    required int maxConnections,
    SslOptions? ssl,
  }) : _readTimeout = readTimeout,
       _client = _buildClient(idleTimeout, connectTimeout, maxConnections, ssl);

  static io.HttpClient _buildClient(
    Duration idleTimeout,
    Duration connectTimeout,
    int maxConnections,
    SslOptions? ssl,
  ) {
    io.SecurityContext? ctx;

    if (ssl != null) {
      final needsCtx =
          ssl.trustedCertificates != null ||
          ssl.trustedCertificatesPath != null ||
          ssl.clientCertificate != null ||
          ssl.clientCertificatePath != null ||
          ssl.privateKey != null ||
          ssl.privateKeyPath != null;

      if (needsCtx) {
        ctx = io.SecurityContext(withTrustedRoots: true);

        if (ssl.trustedCertificates != null) {
          ctx.setTrustedCertificatesBytes(ssl.trustedCertificates!);
        } else if (ssl.trustedCertificatesPath != null) {
          ctx.setTrustedCertificates(ssl.trustedCertificatesPath!);
        }

        if (ssl.clientCertificate != null) {
          ctx.useCertificateChainBytes(ssl.clientCertificate!);
        } else if (ssl.clientCertificatePath != null) {
          ctx.useCertificateChain(ssl.clientCertificatePath!);
        }

        if (ssl.privateKey != null) {
          ctx.usePrivateKeyBytes(
            ssl.privateKey!,
            password: ssl.privateKeyPassword,
          );
        } else if (ssl.privateKeyPath != null) {
          ctx.usePrivateKey(
            ssl.privateKeyPath!,
            password: ssl.privateKeyPassword,
          );
        }
      }
    }

    final client = ctx != null ? io.HttpClient(context: ctx) : io.HttpClient();

    client
      ..idleTimeout = idleTimeout
      ..connectionTimeout = connectTimeout
      ..maxConnectionsPerHost = maxConnections;

    if (ssl?.skipCertificateVerification == true) {
      client.badCertificateCallback = (_, __, ___) => true;
    }

    return client;
  }

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<dynamic>? cancelFuture,
  ) async {
    final ioReq = await _client.openUrl(options.method, options.uri);
    options.headers.forEach((name, value) {
      if (value != null) ioReq.headers.set(name, value.toString());
    });

    if (requestStream != null) {
      await requestStream.forEach(ioReq.add);
    }
    // readTimeout bounds every wait for response bytes: the status line
    // and headers, then each chunk of the body.
    final readTimeout = _readTimeout;
    final ioResp = readTimeout == null
        ? await ioReq.close()
        : await ioReq.close().timeout(
            readTimeout,
            onTimeout: () {
              ioReq.abort();
              throw TimeoutException('no response headers', readTimeout);
            },
          );
    final Stream<List<int>> body = readTimeout == null
        ? ioResp
        : ioResp.timeout(readTimeout);

    final bodyBytes = BytesBuilder(copy: false);
    bool trailerException = false;
    try {
      await for (final chunk in body) {
        bodyBytes.add(chunk);
      }
    } on io.HttpException catch (_) {
      if (bodyBytes.isEmpty) rethrow;
      trailerException = true;
    } on StateError catch (_) {
      if (bodyBytes.isEmpty) rethrow;
      trailerException = true;
    }

    final raw = bodyBytes.takeBytes();
    final decoded = trailerException ? _decodeChunked(raw) : raw;

    final headersMap = <String, List<String>>{};
    ioResp.headers.forEach((name, values) => headersMap[name] = values);

    return ResponseBody.fromBytes(
      decoded,
      ioResp.statusCode,
      headers: headersMap,
    );
  }

  @override
  void close({bool force = false}) => _client.close(force: force);

  // Decodes HTTP chunked transfer encoding manually. When dart:io throws an
  // HttpException due to trailing headers, the stream may yield raw wire bytes
  // (chunk-size CRLF chunk-data CRLF ... 0 CRLF) instead of decoded payload.
  // If the buffer doesn't look like chunked encoding, return it unchanged.
  static Uint8List _decodeChunked(Uint8List raw) {
    if (raw.isEmpty) return raw;
    final first = raw[0];
    final isHex =
        (first >= 0x30 && first <= 0x39) ||
        (first >= 0x41 && first <= 0x46) ||
        (first >= 0x61 && first <= 0x66);
    if (!isHex) return raw;

    final out = BytesBuilder();
    int pos = 0;
    while (pos < raw.length) {
      int crPos = pos;
      while (crPos < raw.length - 1 &&
          !(raw[crPos] == 0x0D && raw[crPos + 1] == 0x0A)) {
        crPos++;
      }
      if (crPos >= raw.length - 1) break;

      final sizeHex = String.fromCharCodes(raw.sublist(pos, crPos));
      final chunkSize = int.tryParse(sizeHex.trim(), radix: 16);
      if (chunkSize == null) return raw;
      if (chunkSize == 0) break;

      pos = crPos + 2;
      if (pos + chunkSize > raw.length) {
        out.add(raw.sublist(pos));
        break;
      }
      out.add(raw.sublist(pos, pos + chunkSize));
      pos += chunkSize + 2;
    }

    final result = out.takeBytes();
    return result.isEmpty ? raw : result;
  }
}
