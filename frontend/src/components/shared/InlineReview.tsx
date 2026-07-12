import React from "react";
import { CheckCircle2 } from "lucide-react";
import type { ReviewItem } from "../../services/priorityBoard";

export interface InlineReviewProps {
  review: ReviewItem;
  onAccept: () => void;
  onEdit: () => void;
}

export function InlineReview({
  review,
  onAccept,
  onEdit,
}: InlineReviewProps) {
  return (
    <div className="v3-review">
      <div className="v3-review__text">
        → <strong>{review.label}</strong>
      </div>
      <button className="v3-review-btn v3-review-btn--accept" onClick={(e) => { e.stopPropagation(); onAccept(); }} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <CheckCircle2 size={14} /> Looks good
      </button>
      <button className="v3-review-btn v3-review-btn--edit" onClick={(e) => { e.stopPropagation(); onEdit(); }}>
        ✎ Not quite
      </button>
    </div>
  );
}
