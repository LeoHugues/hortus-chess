<?php

namespace App\Notification;

/**
 * The cryptography of Web Push, with PHP's OpenSSL alone: the message encrypted for the browser
 * (RFC 8291, « aes128gcm » of RFC 8188) and the server's signature for the push service (VAPID, RFC 8292).
 * Keys are P-256 (prime256v1): private keys as their 32-byte secret, public keys as the 65-byte
 * uncompressed point, both in base64url, as the browsers give and take them.
 */
final class WebPushCrypto
{
    /** The DER of a P-256 SubjectPublicKeyInfo, before the 65 bytes of the point. */
    private const PUBLIC_KEY_PREFIX = '3059301306072a8648ce3d020106082a8648ce3d030107034200';

    /** The order n of P-256, big-endian. */
    private const ORDER = "\xff\xff\xff\xff\x00\x00\x00\x00\xff\xff\xff\xff\xff\xff\xff\xff\xbc\xe6\xfa\xad\xa7\x17\x9e\x84\xf3\xb9\xca\xc2\xfc\x63\x25\x51";

    /** A record holds the whole message: a notification is at most 4 KB. */
    private const RECORD_SIZE = 4096;

    /** A new key pair. @return array{private: string, public: string} in base64url */
    public static function newKeys(): array
    {
        $secret = self::newSecret();

        return ['private' => $secret, 'public' => self::publicKeyOf($secret)];
    }

    /** The public key that goes with a private one, in base64url. */
    public static function publicKeyOf(string $privateKey): string
    {
        return self::encode(self::publicPoint(self::privateKey($privateKey)));
    }

    /**
     * The body of a push message (RFC 8291): the plaintext encrypted for the browser that gave [p256dh] and
     * [auth] when it subscribed. [salt] and [serverKey] are drawn at random; tests set them.
     */
    public static function encrypt(string $plaintext, string $p256dh, string $auth, ?string $salt = null, ?string $serverKey = null): string
    {
        $userAgentPublic = self::decode($p256dh);
        $authSecret = self::decode($auth);
        if (65 !== \strlen($userAgentPublic) || "\x04" !== $userAgentPublic[0] || 16 !== \strlen($authSecret)) {
            throw new \InvalidArgumentException('Not the keys of a push subscription.');
        }
        $salt ??= random_bytes(16);
        $server = self::privateKey($serverKey ?? self::newSecret());
        $serverPublic = self::publicPoint($server);

        $peer = openssl_pkey_get_public(self::pem('PUBLIC KEY', hex2bin(self::PUBLIC_KEY_PREFIX).$userAgentPublic));
        $shared = false !== $peer ? openssl_pkey_derive($peer, $server) : false;
        if (false === $shared) {
            throw new \InvalidArgumentException('The browser’s public key is not a point of P-256.');
        }

        $keys = self::keys($shared, $authSecret, $userAgentPublic, $serverPublic, $salt);
        // One record, the last: the plaintext then the delimiter 0x02 (RFC 8188).
        $ciphertext = openssl_encrypt($plaintext."\x02", 'aes-128-gcm', $keys['cek'], \OPENSSL_RAW_DATA, $keys['nonce'], $tag);
        if (false === $ciphertext) {
            throw new \RuntimeException('OpenSSL cannot encrypt with AES-128-GCM.');
        }

        return $salt.pack('N', self::RECORD_SIZE).\chr(65).$serverPublic.$ciphertext.$tag;
    }

    /**
     * The key and nonce of the content (RFC 8291 § 3.4, RFC 8188 § 2.2).
     *
     * @return array{cek: string, nonce: string}
     */
    public static function keys(string $sharedSecret, string $authSecret, string $userAgentPublic, string $serverPublic, string $salt): array
    {
        $ikm = hash_hkdf('sha256', $sharedSecret, 32, "WebPush: info\x00".$userAgentPublic.$serverPublic, $authSecret);

        return [
            'cek' => hash_hkdf('sha256', $ikm, 16, "Content-Encoding: aes128gcm\x00", $salt),
            'nonce' => hash_hkdf('sha256', $ikm, 12, "Content-Encoding: nonce\x00", $salt),
        ];
    }

    /**
     * The Authorization header of a push (VAPID, RFC 8292): a JWT signed with the server's key, for the
     * push service at [endpoint]'s origin, valid 12 hours. [subject]: how the push service reaches us.
     */
    public static function vapidAuthorization(string $endpoint, string $privateKey, string $subject, ?int $now = null): string
    {
        $parts = parse_url($endpoint);
        if (!isset($parts['scheme'], $parts['host'])) {
            throw new \InvalidArgumentException('Not the address of a push service.');
        }
        $audience = $parts['scheme'].'://'.$parts['host'].(isset($parts['port']) ? ':'.$parts['port'] : '');
        $key = self::privateKey($privateKey);
        $input = self::encode((string) json_encode(['typ' => 'JWT', 'alg' => 'ES256']))
            .'.'.self::encode((string) json_encode(['aud' => $audience, 'exp' => ($now ?? time()) + 12 * 3600, 'sub' => $subject], \JSON_UNESCAPED_SLASHES));
        if (!openssl_sign($input, $der, $key, \OPENSSL_ALGO_SHA256)) {
            throw new \RuntimeException('The VAPID key cannot sign.');
        }

        return \sprintf('vapid t=%s.%s, k=%s', $input, self::encode(self::rawSignature($der)), self::encode(self::publicPoint($key)));
    }

    public static function encode(string $bytes): string
    {
        return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
    }

    public static function decode(string $text): string
    {
        return (string) base64_decode(strtr(trim($text), '-_', '+/'), true);
    }

    /**
     * A random secret between 1 and the order of the curve. Drawn here rather than by openssl_pkey_new,
     * which needs an openssl.cnf that PHP for Windows does not always find.
     */
    private static function newSecret(): string
    {
        do {
            $d = random_bytes(32);
        } while (strcmp($d, self::ORDER) >= 0 || $d === str_repeat("\x00", 32));

        return self::encode($d);
    }

    /** A private key from its 32-byte secret: OpenSSL works out the public point (SEC 1 ECPrivateKey). */
    private static function privateKey(string $secret): \OpenSSLAsymmetricKey
    {
        $d = self::decode($secret);
        if (32 !== \strlen($d)) {
            throw new \InvalidArgumentException('A P-256 private key is 32 bytes in base64url.');
        }
        $key = openssl_pkey_get_private(self::pem('EC PRIVATE KEY', hex2bin('30310201010420').$d.hex2bin('a00a06082a8648ce3d030107')));
        if (false === $key) {
            throw new \InvalidArgumentException('Not a P-256 private key.');
        }

        return $key;
    }

    private static function publicPoint(\OpenSSLAsymmetricKey $key): string
    {
        $ec = ((array) openssl_pkey_get_details($key))['ec'] ?? [];

        return "\x04".self::pad((string) ($ec['x'] ?? '')).self::pad((string) ($ec['y'] ?? ''));
    }

    /** OpenSSL drops the leading zeros of the numbers. */
    private static function pad(string $number): string
    {
        return str_pad($number, 32, "\x00", \STR_PAD_LEFT);
    }

    /** The ECDSA signature as JWT wants it, r then s on 32 bytes each, from OpenSSL's DER sequence. */
    private static function rawSignature(string $der): string
    {
        $offset = 2 + (0x81 === \ord($der[1]) ? 1 : 0);
        $numbers = '';
        for ($i = 0; $i < 2; ++$i) {
            $length = \ord($der[$offset + 1]);
            $numbers .= self::pad(ltrim(substr($der, $offset + 2, $length), "\x00"));
            $offset += 2 + $length;
        }

        return $numbers;
    }

    private static function pem(string $label, string $der): string
    {
        return "-----BEGIN $label-----\n".chunk_split(base64_encode($der), 64, "\n")."-----END $label-----\n";
    }
}
