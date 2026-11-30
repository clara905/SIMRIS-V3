<?php

namespace App\Services;

use App\Services\Contracts\FirebaseTokenVerifier;
use Exception;
use Kreait\Firebase\Contract\Auth as FirebaseAuth;
use Throwable;

class DefaultFirebaseTokenVerifier implements FirebaseTokenVerifier
{
    public function __construct(
        private readonly ?FirebaseAuth $auth = null
    ) {}

    public function verifyIdToken(string $idToken): array
    {
        if ($this->auth === null) {
            // Jika kreait/firebase-php belum diinstall / configured
            // decode manual / tolak jika di production
            throw new Exception('Firebase Auth service belum dikonfigurasi.');
        }

        try {
            $verifiedIdToken = $this->auth->verifyIdToken($idToken);
            $uid = $verifiedIdToken->claims()->get('sub');
            $email = $verifiedIdToken->claims()->get('email');

            return [
                'uid' => $uid,
                'email' => $email,
            ];
        } catch (Throwable $e) {
            throw new Exception('Token Firebase tidak valid: '.$e->getMessage(), 0, $e);
        }
    }
}
