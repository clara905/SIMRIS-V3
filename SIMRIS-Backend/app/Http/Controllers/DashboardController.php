<?php

namespace App\Http\Controllers;

use App\Services\DashboardService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use LogicException;

class DashboardController extends Controller
{
    public function __construct(
        private readonly DashboardService $dashboardService
    ) {}

    public function summary(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'unit_id' => ['sometimes', 'nullable', 'integer', 'exists:unit_organisasi,id'],
            'periode_id' => ['sometimes', 'nullable', 'integer', 'exists:periode_penilaian,id'],
        ]);

        try {
            $summary = $this->dashboardService->getSummary(
                $request->user(),
                isset($validated['unit_id']) ? (int) $validated['unit_id'] : null,
                isset($validated['periode_id']) ? (int) $validated['periode_id'] : null
            );

            return response()->json([
                'message' => 'Ringkasan dashboard berhasil dimuat.',
                'data' => $summary,
            ]);
        } catch (LogicException $e) {
            return response()->json([
                'message' => $e->getMessage(),
            ], 403);
        }
    }

    public function heatmap(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'versi_metode_id' => ['sometimes', 'nullable', 'integer', 'exists:versi_metode_risiko,id'],
            'jenis_penilaian' => ['sometimes', 'string', 'in:INHEREN,RESIDUAL'],
            'unit_id' => ['sometimes', 'nullable', 'integer', 'exists:unit_organisasi,id'],
            'periode_id' => ['sometimes', 'nullable', 'integer', 'exists:periode_penilaian,id'],
        ]);

        try {
            $heatmap = $this->dashboardService->getHeatmap(
                $request->user(),
                isset($validated['versi_metode_id']) ? (int) $validated['versi_metode_id'] : null,
                $validated['jenis_penilaian'] ?? 'RESIDUAL',
                isset($validated['unit_id']) ? (int) $validated['unit_id'] : null,
                isset($validated['periode_id']) ? (int) $validated['periode_id'] : null
            );

            return response()->json([
                'message' => 'Heatmap matriks risiko berhasil dimuat.',
                'data' => $heatmap,
            ]);
        } catch (LogicException $e) {
            return response()->json([
                'message' => $e->getMessage(),
            ], 403);
        }
    }
}
