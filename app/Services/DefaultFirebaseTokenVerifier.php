<?php

namespace App\Services;

use App\Services\Contracts\FirebaseTokenVerifier;
use Exception;
use Kreait\Firebase\Contract\Auth as FirebaseAuth;
use RuntimeException;
use Throwable;

class DefaultFirebaseTokenVerifier implements FirebaseTokenVerifier
{
    public function __construct(
        private readonly ?FirebaseAuthFactory $authFactory = null,
    ) {}

    /**
     * Memverifikasi Firebase ID Token secara eksplisit & lazy menggunakan service-account.json.
     *
     * @return array{uid: string, email: string|null, email_verified: bool}
     */
    public function verifyIdToken(string $idToken): array
    {
        if (trim($idToken) === '') {
            throw new Exception('Token Firebase wajib diisi dan tidak boleh kosong.', 401);
        }

        try {
            $auth = ($this->authFactory ?? new FirebaseAuthFactory())->makeAuth();
        } catch (RuntimeException $e) {
            throw $e;
        } catch (Throwable $e) {
            throw new Exception($e->getMessage(), 401, $e);
        }

        return $this->extractClaims($auth, $idToken);
    }

    /**
     * @return array{uid: string, email: string|null, email_verified: bool}
     */
    private function extractClaims(FirebaseAuth $auth, string $idToken): array
    {
        try {
            $verifiedToken = $auth->verifyIdToken($idToken, false, 60);
            $claims = $verifiedToken->claims();
            $uid = (string) ($claims->get('sub') ?? '');
            $email = $claims->get('email');

            return [
                'uid' => $uid,
                'email' => is_string($email) && $email !== '' ? $email : null,
                'email_verified' => (bool) $claims->get('email_verified', false),
            ];
        } catch (Throwable $e) {
            throw new Exception($e->getMessage(), 401, $e);
        }
    }
}
