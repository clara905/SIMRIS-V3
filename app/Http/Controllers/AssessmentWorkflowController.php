<?php

namespace App\Http\Controllers;

use App\Http\Requests\ReviewAsesmenRequest;
use App\Http\Requests\SubmitAsesmenRequest;
use App\Models\AsesmenRisiko;
use App\Services\AssessmentWorkflowService;
use Illuminate\Http\JsonResponse;
use LogicException;

class AssessmentWorkflowController extends Controller
{
    public function __construct(
        private readonly AssessmentWorkflowService $workflow,
    ) {}

    public function submit(
        SubmitAsesmenRequest $request,
        AsesmenRisiko $asesmen,
    ): JsonResponse {
        try {
            $assessment = $this->workflow->submit(
                $asesmen,
                $request->user()
            );

            return response()->json([
                'message' => 'Asesmen berhasil diajukan.',
                'data' => [
                    'id' => $assessment->id,
                    'status' => $assessment->status,
                ],
            ], 200);
        } catch (LogicException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], 409);
        }
    }

    public function review(
        ReviewAsesmenRequest $request,
        AsesmenRisiko $asesmen,
    ): JsonResponse {
        try {
            $assessment = $this->workflow->review(
                $asesmen,
                $request->user(),
                $request->validated('keputusan'),
                $request->validated('catatan'),
            );

            return response()->json([
                'message' => 'Review asesmen berhasil dicatat.',
                'data' => [
                    'id' => $assessment->id,
                    'status' => $assessment->status,
                ],
            ], 200);
        } catch (LogicException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], 409);
        }
    }
}
