<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Validation\ValidationException;
use Throwable;

class RecaptchaService
{
    private const VERIFY_URL = 'https://www.google.com/recaptcha/api/siteverify';

    /**
     * Verifikasi token Google reCAPTCHA v2 ke server resmi Google.
     *
     * @throws ValidationException
     */
    public function verify(?string $token, ?string $remoteIp = null): void
    {
        $secretKey = trim((string) config('services.recaptcha.secret_key', ''));

        // Izinkan bypass otomatis hanya pada environment local/testing jika secret key belum diisi
        if ($secretKey === '' && app()->environment(['local', 'testing'])) {
            return;
        }

        if ($secretKey === '') {
            throw ValidationException::withMessages([
                'recaptcha_token' => ['Konfigurasi RECAPTCHA_SECRET_KEY pada server belum diatur.'],
            ]);
        }

        $trimmedToken = trim((string) $token);
        if ($trimmedToken === '') {
            throw ValidationException::withMessages([
                'recaptcha_token' => ['Silakan centang verifikasi Google reCAPTCHA terlebih dahulu.'],
            ]);
        }

        try {
            $payload = [
                'secret' => $secretKey,
                'response' => $trimmedToken,
            ];

            if ($remoteIp !== null && trim($remoteIp) !== '') {
                $payload['remoteip'] = trim($remoteIp);
            }

            $response = Http::asForm()
                ->timeout(10)
                ->post(self::VERIFY_URL, $payload);
        } catch (Throwable) {
            throw ValidationException::withMessages([
                'recaptcha_token' => ['Gagal menghubungi layanan verifikasi Google reCAPTCHA. Silakan coba lagi.'],
            ]);
        }

        if (! $response->successful() || $response->json('success') !== true) {
            throw ValidationException::withMessages([
                'recaptcha_token' => ['Verifikasi Google reCAPTCHA tidak valid atau kedaluwarsa. Silakan centang ulang.'],
            ]);
        }
    }
}
