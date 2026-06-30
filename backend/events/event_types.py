from enum import Enum

class DomainEvent(str, Enum):
    # Capture engine lifecycle
    CAPTURE_RECEIVED = "capture.received"
    CAPTURE_COMMITTED = "capture.committed"
    CAPTURE_FAILED = "capture.failed"
    
    # Proposal lifecycle
    PROPOSAL_GENERATED = "proposal.generated"
    PROPOSAL_APPROVED = "proposal.approved"
    PROPOSAL_REJECTED = "proposal.rejected"
    
    # Business logic
    INTERACTION_CREATED = "interaction.created"
    RELATIONSHIP_UPDATED = "relationship.updated"
    DEAL_UPDATED = "deal.updated"
    FOLLOWUP_CREATED = "followup.created"
