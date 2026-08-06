# capture_v3.1 Failure Hypothesis

> [!WARNING]
> **Status: UNVERIFIED HYPOTHESIS**
> This hypothesis is based on a partial sample (22 out of 56 benchmark cases). It cannot be implemented or validated until the full benchmark completes successfully.

## Observation
In the `capture_v3` prompt, we implemented the *Rule of Absolute Restraint* (preventing the AI from hallucinating Deals and Contacts on borderline business emails like newsletters). 

While this successfully prevented Deal/Contact hallucinations, we observed 2 cases (`D3_missing_info_01` and `D7_near_miss_01_interest_only`) where the AI incorrectly output `create_memory` instead.

## The Hypothesis: "Fallback to Memory" Bias
Because Large Language Models are RLHF-trained to be helpful, they have an inherent bias toward performing an action rather than returning an empty array `[]`.

By strictly blocking `create_deal` on near-misses, we squeezed the hallucination into the next most plausible category. The AI reasons: *"I can't create a deal because there's no commitment, but this is clearly an important business interaction, so I must store it as a Relationship Memory."*

## Expected Impact of Fixing
If this hypothesis holds true across the entire 56-case benchmark, we will need to update **Rule 5 (Relationship Memory)** in `capture_v3.1` to explicitly state:
- *"Do NOT use Relationship Memories as a fallback for business updates, deal progressions, or near-misses. Memories are exclusively for personal milestones, preferences, and facts."*

## Validation Criteria
To confirm this hypothesis, the full 56-case benchmark must show that `create_memory` False Positives disproportionately occur on borderline business emails or near-misses (Category D3, D6, D7), rather than on actual personal interactions.
