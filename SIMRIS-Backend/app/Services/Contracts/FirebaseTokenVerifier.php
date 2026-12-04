<?php

namespace App\Services\Contracts;

interface FirebaseTokenVerifier
{
    /**
     * Memverifikasi Firebase ID Token dan mengembalikan decoded payload / UID.
     *
     * @param string $idToken
     * @return array{uid: string, email?: string|null, email_verified?: bool}
     *
     * @throws \Exception Jika token invalid atau kedaluwarsa.
     */
    public function verifyIdToken(string $idToken): array;
}
