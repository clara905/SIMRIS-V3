<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreProgresPenangananRequest;
use App\Models\RencanaPenanganan;
use App\Services\ProgresPenangananService;
use Illuminate\Http\JsonResponse;
use LogicException;

class ProgresPenangananController extends Controller
{
    public function __construct(
        private readonly ProgresPenangananService $service,
    ) {}

    public function store(
        StoreProgresPenangananRequest $request,
        RencanaPenanganan $rencana,
    ): JsonResponse {
        try {
            $payload = $request->validated();
            if ($request->hasFile('file')) {
                $payload['file'] = $request->file('file');
            }
            if ($request->hasFile('bukti_files')) {
                $payload['bukti_files'] = $request->file('bukti_files');
            }

            $progress = $this->service->create(
                $rencana,
                $request->user(),
                $payload,
            );

            return response()->json([
                'message' => 'Progres penanganan berhasil dicatat.',
                'data' => $progress,
            ], 201);
        } catch (LogicException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], 409);
        }
    }
}
