<?php

namespace App\Services;

use Exception;
use Kreait\Firebase\Contract\Auth as FirebaseAuth;
use Kreait\Firebase\Factory;
use RuntimeException;

class FirebaseAuthFactory
{
    /**
     * Membuat instance Firebase Auth secara eksplisit & lazy dari service-account.json.
     *
     * @throws RuntimeException Jika konfigurasi Firebase belum diatur.
     * @throws Exception Jika file credential tidak ditemukan.
     */
    public function makeAuth(): FirebaseAuth
    {
        if (app()->resolved(FirebaseAuth::class)) {
            return app(FirebaseAuth::class);
        }

        $credentialsPath = config('services.firebase.credentials')
            ?: env('FIREBASE_CREDENTIALS', 'storage/app/firebase/service-account.json');

        if (! is_string($credentialsPath) || trim($credentialsPath) === '') {
            throw new RuntimeException(
                'Layanan autentikasi Firebase belum dikonfigurasi (FIREBASE_PROJECT_ID atau FIREBASE_CREDENTIALS belum diatur).',
                503
            );
        }

        $fullPath = $this->resolveAbsolutePath(trim($credentialsPath));

        if (! file_exists($fullPath)) {
            throw new Exception('File credential Firebase tidak ditemukan di: '.$fullPath, 401);
        }

        $factory = (new Factory())->withServiceAccount($fullPath);

        if ($projectId = (config('services.firebase.project_id') ?: env('FIREBASE_PROJECT_ID'))) {
            $factory = $factory->withProjectId((string) $projectId);
        }

        return $factory->createAuth();
    }

    private function resolveAbsolutePath(string $credentialsPath): string
    {
        $isAbsolute = str_starts_with($credentialsPath, '/')
            || str_starts_with($credentialsPath, '\\')
            || preg_match('/^[A-Za-z]:[\\\\\/]/', $credentialsPath) === 1;

        return $isAbsolute ? $credentialsPath : base_path($credentialsPath);
    }
}
