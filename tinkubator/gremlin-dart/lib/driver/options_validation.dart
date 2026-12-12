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

// Checks for connection settings and URLs. The package barrel does not export
// this file. Each check throws an ArgumentError naming the field, and runs
// before any socket is opened.

import 'dart:io' show InternetAddress, InternetAddressType;

import 'connection.dart';

/// Checks every field of [options], including its [SslOptions].
void validateConnectionOptions(ConnectionOptions options) {
  if (options.connectTimeout <= Duration.zero) {
    throw ArgumentError.value(
      options.connectTimeout,
      'connectTimeout',
      'must be greater than zero',
    );
  }
  final readTimeout = options.readTimeout;
  if (readTimeout != null && readTimeout <= Duration.zero) {
    throw ArgumentError.value(
      readTimeout,
      'readTimeout',
      'must be null or greater than zero',
    );
  }
  if (options.idleTimeout <= Duration.zero) {
    throw ArgumentError.value(
      options.idleTimeout,
      'idleTimeout',
      'must be greater than zero',
    );
  }
  if (options.maxConnections < 1) {
    throw ArgumentError.value(
      options.maxConnections,
      'maxConnections',
      'must be at least 1',
    );
  }
  final ssl = options.ssl;
  if (ssl != null) _validateSsl(ssl);
}

void _validateSsl(SslOptions ssl) {
  void atMostOne(Object? bytes, Object? path, String field) {
    if (bytes != null && path != null) {
      throw ArgumentError(
        'give either ssl.$field or ssl.${field}Path, not both',
        'ssl.$field, ssl.${field}Path',
      );
    }
  }

  atMostOne(
    ssl.trustedCertificates,
    ssl.trustedCertificatesPath,
    'trustedCertificates',
  );
  atMostOne(
    ssl.clientCertificate,
    ssl.clientCertificatePath,
    'clientCertificate',
  );
  atMostOne(ssl.privateKey, ssl.privateKeyPath, 'privateKey');

  final hasCertificate =
      ssl.clientCertificate != null || ssl.clientCertificatePath != null;
  final hasKey = ssl.privateKey != null || ssl.privateKeyPath != null;
  if (hasCertificate != hasKey) {
    throw ArgumentError(
      'a client certificate needs a private key and a private key needs a '
          'client certificate',
      'ssl.clientCertificate, ssl.privateKey',
    );
  }
  if (ssl.privateKeyPassword != null && !hasKey) {
    throw ArgumentError(
      'is only allowed with ssl.privateKey or ssl.privateKeyPath',
      'ssl.privateKeyPassword',
    );
  }
  final hasTrusted =
      ssl.trustedCertificates != null || ssl.trustedCertificatesPath != null;
  if (ssl.skipCertificateVerification && hasTrusted) {
    throw ArgumentError(
      'skipping certificate verification contradicts giving trusted '
          'certificates',
      'ssl.skipCertificateVerification, ssl.trustedCertificates',
    );
  }
}

/// Parses [url] and checks that it is an absolute `http` or `https` URI with
/// a non-empty host and no fragment.
Uri validateConnectionUrl(String url, [String name = 'url']) {
  final uri = Uri.tryParse(url);
  if (uri == null) {
    throw ArgumentError.value(url, name, 'is not a valid URI');
  }
  if (uri.scheme != 'http' && uri.scheme != 'https') {
    throw ArgumentError.value(
      url,
      name,
      'must be an absolute URI with scheme http or https',
    );
  }
  if (uri.host.isEmpty) {
    throw ArgumentError.value(url, name, 'must have a host');
  }
  if (uri.hasFragment) {
    throw ArgumentError.value(url, name, 'must not have a fragment');
  }
  return uri;
}

final _hostLabel = RegExp(r'^[A-Za-z0-9]([A-Za-z0-9_-]{0,61}[A-Za-z0-9])?$');
final _numeric = RegExp(r'^[0-9.]+$');

/// Checks that [address] is a host name, an IPv4 address or a bracketed IPv6
/// address, with no scheme, port or path.
void validateContactPoint(String address) {
  if (address.startsWith('[') && address.endsWith(']')) {
    final inner = address.substring(1, address.length - 1);
    if (InternetAddress.tryParse(inner)?.type == InternetAddressType.IPv6) {
      return;
    }
    throw ArgumentError.value(
      address,
      'contactPoint',
      'is not a valid bracketed IPv6 address',
    );
  }
  if (_numeric.hasMatch(address)) {
    if (InternetAddress.tryParse(address)?.type == InternetAddressType.IPv4) {
      return;
    }
    throw ArgumentError.value(
      address,
      'contactPoint',
      'is not a valid IPv4 address',
    );
  }
  if (address.isEmpty ||
      address.length > 253 ||
      !address.split('.').every(_hostLabel.hasMatch)) {
    throw ArgumentError.value(
      address,
      'contactPoint',
      'must be a host name, an IPv4 address or a bracketed IPv6 address, '
          'with no scheme, port or path',
    );
  }
}
