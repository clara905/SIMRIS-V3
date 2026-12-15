<?php

namespace App\Http\Controllers;

use App\Http\Requests\ReviewAsesmenRequest;
use App\Http\Requests\SubmitAsesmenRequest;
use App\Models\AsesmenRisiko;
use App\Services\AssessmentWorkflowService;
use App\Services\AsesmenReviewQueueService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use LogicException;

class AssessmentWorkflowController extends Controller
{
    public function __construct(
        private readonly AssessmentWorkflowService $workflow,
        private readonly AsesmenReviewQueueService $reviewQueueService,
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

    public function reviewQueue(Request $request): JsonResponse
    {
        $query = $this->reviewQueueService->getReviewQueueQuery($request->user());

        if ($query === null) {
            return response()->json([
                'message' => 'Role Anda tidak memiliki akses ke antrean review asesmen.',
            ], 403);
        }

        $perPage = min((int) $request->query('per_page', 15), 100);
        $paginated = $query->orderByDesc('id')->paginate($perPage);
        $this->reviewQueueService->attachCreatorIsKasub($paginated->getCollection());

        return response()->json($paginated);
    }
}
