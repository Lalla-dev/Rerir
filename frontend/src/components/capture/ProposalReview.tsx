import React, { useState, useEffect } from 'react';
import type { CaptureResponse, CaptureProposal, CommitDecision, ProposalAction } from '../../services/capture';
import { commitProposals, submitFeedback } from '../../services/capture';
import { 
  SparklesIcon, UserIcon, CalendarIcon, 
  CurrencyDollarIcon, ChatBubbleLeftRightIcon, ExclamationTriangleIcon,
  DocumentDuplicateIcon, CheckCircleIcon
} from '@heroicons/react/24/outline';
import { CheckCircleIcon as SolidCheckIcon } from '@heroicons/react/24/solid';
import { TrustLayer } from '../trust/TrustLayer';
import { motion, AnimatePresence } from 'motion/react';
import { cardTransition, listContainer, listItem } from '../../lib/motion';
import { usePostHog } from 'posthog-js/react';

interface ProposalReviewProps {
  captureResponse: CaptureResponse;
  onCommitComplete: (result: unknown) => void;
  onCancel: () => void;
}

export function ProposalReview({ captureResponse, onCommitComplete, onCancel }: ProposalReviewProps) {
  const posthog = usePostHog();
  
  useEffect(() => {
    posthog?.capture('Proposal Viewed', { proposals_count: captureResponse.proposals.length });
  }, [captureResponse.capture_event_id, posthog]);

  const sortedProposals = [...captureResponse.proposals].sort((a, b) => b.confidence - a.confidence);

  const [decisions, setDecisions] = useState<Record<string, CommitDecision>>(
    sortedProposals.reduce((acc, prop) => {
      acc[prop.id] = { proposal_id: prop.id, action: prop.confidence > 0.6 ? 'accept' : 'reject' };
      return acc;
    }, {} as Record<string, CommitDecision>)
  );
  
  const [activeIndex, setActiveIndex] = useState(0);
  const [editingField, setEditingField] = useState<{ id: string, key: string } | null>(null);
  const [isCommitting, setIsCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleToggleAction = (id: string, action: ProposalAction) => {
    setDecisions(prev => ({ ...prev, [id]: { ...prev[id], action } }));
    posthog?.capture(`Proposal ${action.charAt(0).toUpperCase() + action.slice(1)}`);
  };

  const handleCommit = React.useCallback(async () => {
    setIsCommitting(true);
    setError(null);
    try {
      const decisionList = Object.values(decisions);
      const result = await commitProposals(captureResponse.capture_event_id, { decisions: decisionList });
      posthog?.capture('Capture Approved', { total: decisionList.length });
      onCommitComplete(result);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } }, message?: string };
      setError(e?.response?.data?.detail || e?.message || 'Failed to commit proposals');
      setIsCommitting(false);
    }
  }, [decisions, captureResponse.capture_event_id, onCommitComplete, posthog]);

  const updateField = (id: string, key: string, value: string) => {
    setDecisions(prev => {
      const existing = prev[id];
      const baseData = captureResponse.proposals.find(p => p.id === id)?.data || {};
      const edited_data = { ...(existing.edited_data || baseData), [key]: value };
      return { ...prev, [id]: { ...existing, action: 'edit', edited_data } };
    });
  };

  const getProposalIcon = (type: string) => {
    switch(type) {
      case 'create_memory': return <ChatBubbleLeftRightIcon className="w-5 h-5 text-gray-500" />;
      case 'create_followup': return <CalendarIcon className="w-5 h-5 text-gray-500" />;
      case 'create_deal': 
      case 'update_deal': return <CurrencyDollarIcon className="w-5 h-5 text-gray-500" />;
      case 'create_contact':
      case 'update_contact': return <UserIcon className="w-5 h-5 text-gray-500" />;
      case 'merge_contact': return <DocumentDuplicateIcon className="w-5 h-5 text-gray-500" />;
      case 'risk_flag': return <ExclamationTriangleIcon className="w-5 h-5 text-red-400" />;
      default: return <SparklesIcon className="w-5 h-5 text-purple-500" />;
    }
  };

  const humanizeProposalTitle = (prop: CaptureProposal) => {
    switch(prop.type) {
      case 'create_memory': return 'Noted a memory';
      case 'create_followup': return 'Scheduled a follow-up';
      case 'create_deal': return 'Created a deal';
      case 'update_deal': return 'Updated deal';
      case 'merge_contact': return 'Merge contact';
      case 'competitor_mention': return 'Noted competitor mention';
      case 'buying_signal': return 'Noted buying signal';
      case 'risk_flag': return 'Flagged a risk';
      default: return prop.type.replace('_', ' ');
    }
  };

  const renderEditableText = (prop: CaptureProposal, key: string, value: any, styleClass: string = "text-gray-900") => {
    const isEditing = editingField?.id === prop.id && editingField?.key === key;
    if (isEditing) {
      return (
        <input 
          autoFocus
          className="border-b-2 border-purple-400 focus:outline-none bg-transparent px-1 font-medium text-gray-900 w-full"
          value={value || ''}
          onChange={e => updateField(prop.id, key, e.target.value)}
          onBlur={() => setEditingField(null)}
          onKeyDown={e => e.key === 'Enter' && setEditingField(null)}
        />
      );
    }
    return (
      <span 
        className={`cursor-pointer hover:bg-gray-100 px-1 rounded transition-colors ${styleClass}`}
        onClick={() => setEditingField({ id: prop.id, key })}
      >
        {String(value || '')}
      </span>
    );
  };

  const renderProposalContent = (prop: CaptureProposal) => {
    const isEdited = decisions[prop.id]?.action === 'edit';
    const activeData = (isEdited ? decisions[prop.id].edited_data : prop.data) || {};

    // Merge Contact UI
    if (prop.type === 'merge_contact') {
      return (
        <div className="mt-3 bg-gray-50 rounded-lg p-3 border border-gray-100 flex gap-4 text-sm">
          <div className="flex-1 opacity-60">
            <div className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Current</div>
            <div>{prop.data.current_email || 'No email'}</div>
            <div>{prop.data.current_company || 'No company'}</div>
          </div>
          <div className="flex items-center text-gray-300">→</div>
          <div className="flex-1">
            <div className="text-xs font-semibold text-purple-500 uppercase tracking-wide mb-2">New</div>
            <div className="font-medium text-gray-900">{renderEditableText(prop, 'new_email', activeData.new_email || prop.data.new_email)}</div>
            <div className="font-medium text-gray-900">{renderEditableText(prop, 'new_company', activeData.new_company || prop.data.new_company)}</div>
          </div>
        </div>
      );
    }

    // Natural Language Diffs
    let naturalDescription = <></>;
    switch(prop.type) {
      case 'create_memory':
      case 'log_interaction':
      case 'competitor_mention':
      case 'buying_signal':
      case 'risk_flag':
        const textKey = Object.keys(activeData).find(k => ['text', 'competitor', 'signal', 'risk'].includes(k)) || 'text';
        naturalDescription = <div className="text-[15px] leading-relaxed text-gray-800">{renderEditableText(prop, textKey, activeData[textKey])}</div>;
        break;
      case 'create_followup':
        naturalDescription = (
          <div className="text-[15px] text-gray-800">
            {renderEditableText(prop, 'task', activeData.task)} due on <span className="font-medium">{renderEditableText(prop, 'due_date', activeData.due_date, 'text-purple-600')}</span>
          </div>
        );
        break;
      case 'create_deal':
      case 'update_deal':
        const isUpdate = prop.type === 'update_deal';
        naturalDescription = (
          <div className="text-[15px] text-gray-800">
            {isUpdate ? 'Updating' : 'Creating'} deal {renderEditableText(prop, 'title', activeData.title, 'font-medium')} for <span className="font-medium text-green-600">${renderEditableText(prop, 'value', activeData.value)}</span> in stage <span className="font-medium text-purple-600">{renderEditableText(prop, 'stage', activeData.stage)}</span>.
          </div>
        );
        break;
      default:
        naturalDescription = <div className="text-sm font-mono text-gray-600">{JSON.stringify(activeData)}</div>;
    }

    return (
      <div className="mt-1">
        <div className="mb-3">{naturalDescription}</div>
        {isEdited && <p className="text-[11px] text-gray-400 mt-1 mb-3 italic">Edited</p>}
        
        {activeIndex === sortedProposals.findIndex(p => p.id === prop.id) && (
          <TrustLayer 
            confidence={prop.confidence}
            confidence_reasons={prop.confidence_reasons}
            source_context={prop.source_context}
            undoable={false}
            onFeedback={(correction, reason) => {
              submitFeedback(prop.id, correction, reason).catch(e => console.error(e));
            }}
          />
        )}
      </div>
    );
  };

  const acceptedCount = Object.values(decisions).filter(d => d.action === 'accept' || d.action === 'edit').length;

  return (
    <motion.div 
      {...cardTransition}
      className="bg-white border border-gray-100 rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[85vh] w-full max-w-2xl mx-auto"
    >
      
      {/* Header */}
      <div className="px-6 py-5 bg-white border-b border-gray-50 flex justify-between items-center">
        <div>
          <h3 className="text-lg font-semibold text-gray-900 tracking-tight">New Intelligence</h3>
          <p className="text-[13px] text-gray-500 mt-1">
            For <span className="font-medium text-gray-800">{captureResponse.resolved_contact.name}</span>
          </p>
        </div>
      </div>

      {/* Proposals List */}
      <motion.div 
        variants={listContainer}
        initial="initial"
        animate="animate"
        className="overflow-y-auto p-6 space-y-5 bg-gray-50/30"
      >
        <AnimatePresence mode="popLayout">
          {sortedProposals.length === 0 ? (
            <motion.div key="empty" variants={listItem} className="text-center py-12 text-gray-400 text-sm">Nothing actionable found.</motion.div>
          ) : (
            sortedProposals.map((prop, idx) => {
              const decision = decisions[prop.id];
              const isAccepted = decision?.action === 'accept' || decision?.action === 'edit';
              const isActive = idx === activeIndex;
              
              return (
                <motion.div 
                  layout
                  variants={listItem}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  key={prop.id} 
                onClick={() => setActiveIndex(idx)}
                className={`bg-white rounded-xl p-4 transition-all duration-300 cursor-pointer border ${
                  isAccepted ? 'border-gray-200 shadow-sm' : 'border-transparent opacity-60'
                } ${isActive ? 'ring-1 ring-purple-200 shadow-md transform scale-[1.01]' : ''}`}
              >
                <div className="flex items-center gap-3 mb-3">
                  <button 
                    onClick={(e) => { e.stopPropagation(); handleToggleAction(prop.id, isAccepted ? 'reject' : 'accept'); }}
                    className="focus:outline-none flex-shrink-0"
                  >
                    {isAccepted ? (
                      <SolidCheckIcon className="w-6 h-6 text-purple-600 transition-transform" />
                    ) : (
                      <CheckCircleIcon className="w-6 h-6 text-gray-300 transition-transform" />
                    )}
                  </button>
                  <div className="flex items-center gap-2">
                    {getProposalIcon(prop.type)}
                    <span className={`text-[14px] font-medium ${isAccepted ? 'text-gray-900' : 'text-gray-400'}`}>
                      {humanizeProposalTitle(prop)}
                    </span>
                  </div>
                </div>
                
                <div className="pl-9">
                  {renderProposalContent(prop)}
                </div>
                </motion.div>
              );
            })
          )}
        </AnimatePresence>
      </motion.div>

      {/* Footer */}
      <div className="px-6 py-4 bg-white border-t border-gray-50 flex justify-between items-center">
        <div className="text-[13px] text-gray-500">
          Changes can be reversed later.
        </div>
        
        {error && <div className="text-xs text-red-500 font-medium mr-4">{error}</div>}
        
        <div className="flex gap-3">
          <button 
            onClick={onCancel}
            disabled={isCommitting}
            className="px-4 py-2 text-[14px] font-medium text-gray-500 hover:text-gray-900 transition-colors"
          >
            Dismiss
          </button>
          <button
            onClick={handleCommit}
            disabled={isCommitting || acceptedCount === 0}
            className={`px-6 py-2 text-[14px] font-medium rounded-lg transition-all duration-300 ${
              isCommitting 
                ? 'bg-purple-100 text-purple-400' 
                : 'bg-purple-600 text-white hover:bg-purple-700 shadow-md hover:shadow-lg'
            }`}
          >
            {isCommitting ? 'Saving...' : 'Looks good'}
          </button>
        </div>
      </div>
    </motion.div>
  );
}
