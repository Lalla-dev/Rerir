import React, { useState } from 'react';
import type { CaptureResponse, CaptureProposal, CommitDecision, ProposalAction } from '../../services/capture';
import { commitProposals } from '../../services/capture';
import { 
  SparklesIcon, UserIcon, CalendarIcon, PencilIcon,
  CurrencyDollarIcon, ChatBubbleLeftRightIcon, ExclamationTriangleIcon
} from '@heroicons/react/24/outline';
import { CheckCircleIcon as SolidCheckIcon } from '@heroicons/react/24/solid';

interface ProposalReviewProps {
  captureResponse: CaptureResponse;
  onCommitComplete: (result: unknown) => void;
  onCancel: () => void;
}

export function ProposalReview({ captureResponse, onCommitComplete, onCancel }: ProposalReviewProps) {
  // Sort proposals by confidence descending
  const sortedProposals = [...captureResponse.proposals].sort((a, b) => b.confidence - a.confidence);

  const [decisions, setDecisions] = useState<Record<string, CommitDecision>>(
    sortedProposals.reduce((acc, prop) => {
      acc[prop.id] = { proposal_id: prop.id, action: prop.confidence > 0.6 ? 'accept' : 'reject' };
      return acc;
    }, {} as Record<string, CommitDecision>)
  );
  
  const [activeIndex, setActiveIndex] = useState(0);
  
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editFormData, setEditFormData] = React.useState<Record<string, unknown>>({});
  const [isCommitting, setIsCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleToggleAction = (id: string, action: ProposalAction) => {
    setDecisions(prev => ({
      ...prev,
      [id]: { ...prev[id], action }
    }));
  };

  const handleBulkAction = (action: 'accept' | 'reject') => {
    setDecisions(
      sortedProposals.reduce((acc, prop) => {
        acc[prop.id] = { proposal_id: prop.id, action };
        return acc;
      }, {} as Record<string, CommitDecision>)
    );
  };

  const handleCommit = React.useCallback(async () => {
    setIsCommitting(true);
    setError(null);
    try {
      const decisionList = Object.values(decisions);
      const result = await commitProposals(captureResponse.capture_event_id, { decisions: decisionList });
      onCommitComplete(result);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } }, message?: string };
      setError(e?.response?.data?.detail || e?.message || 'Failed to commit proposals');
      setIsCommitting(false);
    }
  }, [decisions, captureResponse.capture_event_id, onCommitComplete]);

  React.useEffect(() => {
    if (editingId) return; // Disable shortcuts while editing

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        handleCommit();
        return;
      }
      
      if (e.key === 'j') {
        setActiveIndex(prev => Math.min(prev + 1, sortedProposals.length - 1));
      } else if (e.key === 'k') {
        setActiveIndex(prev => Math.max(prev - 1, 0));
      } else if (e.key === 'a') {
        handleToggleAction(sortedProposals[activeIndex].id, 'accept');
      } else if (e.key === 'r') {
        handleToggleAction(sortedProposals[activeIndex].id, 'reject');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, sortedProposals, editingId, decisions, handleCommit]);

  const startEdit = (prop: CaptureProposal) => {
    setEditingId(prop.id);
    setEditFormData(prop.data);
  };

  const saveEdit = (id: string) => {
    setDecisions(prev => ({
      ...prev,
      [id]: { proposal_id: id, action: 'edit', edited_data: editFormData }
    }));
    setEditingId(null);
  };



  const getProposalIcon = (type: string) => {
    switch(type) {
      case 'create_memory': return <ChatBubbleLeftRightIcon className="w-5 h-5 text-blue-500" />;
      case 'create_followup': return <CalendarIcon className="w-5 h-5 text-amber-500" />;
      case 'create_deal': 
      case 'update_deal': return <CurrencyDollarIcon className="w-5 h-5 text-green-500" />;
      case 'create_contact':
      case 'update_contact': return <UserIcon className="w-5 h-5 text-indigo-500" />;
      case 'risk_flag': return <ExclamationTriangleIcon className="w-5 h-5 text-red-500" />;
      default: return <SparklesIcon className="w-5 h-5 text-purple-500" />;
    }
  };

  const getProposalTitle = (prop: CaptureProposal) => {
    switch(prop.type) {
      case 'create_memory': return 'Memory';
      case 'create_followup': return 'Follow-up';
      case 'create_deal': return 'New Deal';
      case 'update_deal': return 'Deal Update';
      case 'competitor_mention': return 'Competitor Alert';
      case 'buying_signal': return 'Buying Signal';
      case 'risk_flag': return 'Risk Flag';
      default: return prop.type.replace('_', ' ');
    }
  };

  const renderProposalContent = (prop: CaptureProposal) => {
    const data = prop.data;
    
    if (editingId === prop.id) {
      return (
        <div className="mt-2 space-y-2 bg-gray-50 p-3 rounded-lg border border-gray-200">
          {Object.keys(data).map((k) => (
            <div key={k}>
              <label className="block text-xs font-medium text-gray-500 mb-1 capitalize">{k.replace('_', ' ')}</label>
              <input 
                type="text" 
                className="w-full text-sm border-gray-300 rounded shadow-sm py-1 px-2 focus:ring-blue-500 focus:border-blue-500" 
                value={String(editFormData[k] || '')}
                onChange={(e) => setEditFormData({...editFormData, [k]: e.target.value})}
              />
            </div>
          ))}
          <div className="flex justify-end gap-2 mt-3">
            <button onClick={() => setEditingId(null)} className="text-xs text-gray-500 hover:text-gray-700 px-2 py-1">Cancel</button>
            <button onClick={() => saveEdit(prop.id)} className="text-xs bg-blue-600 text-white hover:bg-blue-700 rounded px-3 py-1 font-medium">Save Changes</button>
          </div>
        </div>
      );
    }

    let displayData: string;
    let metaData = '';
    
    switch(prop.type) {
      case 'create_memory':
      case 'log_interaction':
      case 'competitor_mention':
      case 'buying_signal':
      case 'risk_flag':
        displayData = data.text || data.competitor || data.signal || data.risk || JSON.stringify(data);
        metaData = data.tags?.join(', ') || '';
        break;
      case 'create_followup':
        displayData = data.task;
        metaData = `Due: ${data.due_date ? new Date(data.due_date).toLocaleDateString() : 'None'} · Priority: ${data.priority || 'Normal'}`;
        break;
      case 'create_deal':
      case 'update_deal':
        displayData = `${data.title} → $${data.value?.toLocaleString()}`;
        metaData = `Stage: ${data.stage}`;
        break;
      default:
        displayData = JSON.stringify(data);
    }

    const isEdited = decisions[prop.id]?.action === 'edit';
    const activeData = isEdited ? decisions[prop.id].edited_data : undefined;
    
    if (activeData) {
      if (activeData.text) displayData = activeData.text;
      if (activeData.task) displayData = activeData.task;
      if (activeData.title) displayData = `${activeData.title} → $${activeData.value?.toLocaleString()}`;
    }

    const isUpdate = prop.type === 'update_deal' || prop.type === 'update_contact';

    return (
      <div className="mt-1">
        {isUpdate ? (
          <div className="text-sm font-mono bg-green-50/50 p-2 rounded border border-green-100/50">
            {Object.entries(activeData || data).map(([k, v]) => (
               <div key={k} className="flex gap-2">
                 <span className="text-green-600 select-none">+</span>
                 <span className="text-gray-600 font-medium">{k}:</span>
                 <span className="text-gray-900">{String(v)}</span>
               </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-gray-800">{displayData}</p>
        )}
        {metaData && !isUpdate && <p className="text-xs text-gray-500 mt-1">{metaData}</p>}
        {isEdited && <p className="text-xs text-blue-600 mt-1 italic font-medium">✎ Edited</p>}
      </div>
    );
  };

  const getConfidenceColor = (score: number) => {
    if (score >= 0.85) return 'text-green-600 bg-green-100';
    if (score >= 0.6) return 'text-amber-600 bg-amber-100';
    return 'text-gray-600 bg-gray-100';
  };

  const acceptedCount = Object.values(decisions).filter(d => d.action === 'accept' || d.action === 'edit').length;

  return (
    <div className="bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden flex flex-col max-h-[80vh] animate-in fade-in slide-in-from-bottom-4 duration-300">
      
      {/* Header */}
      <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex justify-between items-center">
        <div>
          <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
            <SparklesIcon className="w-4 h-4 text-purple-600" />
            Capture Processed <span className="text-gray-400 font-normal">({captureResponse.processing_time_ms}ms)</span>
          </h3>
          <p className="text-xs text-gray-600 mt-1">
            Contact: <span className="font-medium text-gray-900">{captureResponse.resolved_contact.name}</span>
            {captureResponse.resolved_contact.company && ` (${captureResponse.resolved_contact.company})`}
            {captureResponse.resolved_contact.is_new && <span className="ml-2 bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded text-[10px] uppercase font-bold">New</span>}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => handleBulkAction('accept')} className="text-xs font-medium text-gray-600 hover:text-green-600 px-2 py-1 rounded border border-gray-200 bg-white">Approve All</button>
          <button onClick={() => handleBulkAction('reject')} className="text-xs font-medium text-gray-600 hover:text-red-600 px-2 py-1 rounded border border-gray-200 bg-white">Reject All</button>
        </div>
      </div>

      {/* Proposals List */}
      <div className="overflow-y-auto p-4 space-y-4 bg-gray-50/50">
        {sortedProposals.length === 0 ? (
          <div className="text-center py-8 text-gray-500 text-sm">
            No actionable CRM data extracted from this input.
          </div>
        ) : (
          sortedProposals.map((prop, idx) => {
            const decision = decisions[prop.id];
            const isAccepted = decision?.action === 'accept' || decision?.action === 'edit';
            const isActive = idx === activeIndex;
            
            return (
              <div 
                key={prop.id} 
                onClick={() => setActiveIndex(idx)}
                className={`bg-white border rounded-lg p-3 transition-all cursor-pointer ${
                  isAccepted ? 'border-blue-200 shadow-sm' : 'border-gray-200 opacity-75 grayscale hover:grayscale-0'
                } ${isActive ? 'ring-2 ring-blue-400 ring-offset-1' : ''}`}
              >
                <div className="flex justify-between items-start mb-2">
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={() => handleToggleAction(prop.id, isAccepted ? 'reject' : 'accept')}
                      className="focus:outline-none transition-colors"
                    >
                      {isAccepted ? (
                        <SolidCheckIcon className="w-5 h-5 text-blue-600" />
                      ) : (
                        <div className="w-5 h-5 rounded-full border-2 border-gray-300"></div>
                      )}
                    </button>
                    <div className="flex items-center gap-1.5">
                      {getProposalIcon(prop.type)}
                      <span className={`text-sm font-semibold capitalize ${isAccepted ? 'text-gray-900' : 'text-gray-500'}`}>
                        {getProposalTitle(prop)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${getConfidenceColor(prop.confidence)}`} title={prop.reasoning}>
                      {Math.round(prop.confidence * 100)}% Conf
                    </span>
                    {isAccepted && (
                      <button 
                        onClick={() => startEdit(prop)}
                        className="text-gray-400 hover:text-blue-600 p-1"
                        title="Edit proposal"
                      >
                        <PencilIcon className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
                
                <div className="pl-7">
                  {renderProposalContent(prop)}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-3 bg-white border-t border-gray-200 flex justify-between items-center">
        <div className="text-sm font-medium text-gray-700">
          {acceptedCount} / {captureResponse.proposals.length} selected
        </div>
        
        {error && <div className="text-xs text-red-500 font-medium mr-4">{error}</div>}
        
        <div className="flex gap-2">
          <button 
            onClick={onCancel}
            disabled={isCommitting}
            className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
          >
            Dismiss
          </button>
          <button
            onClick={handleCommit}
            disabled={isCommitting || captureResponse.proposals.length === 0}
            className={`px-6 py-2 text-sm font-semibold rounded-lg flex items-center gap-2 transition-all ${
              isCommitting 
                ? 'bg-blue-100 text-blue-400 cursor-not-allowed' 
                : 'bg-blue-600 text-white hover:bg-blue-700 shadow-sm'
            }`}
          >
            {isCommitting ? 'Committing...' : `Confirm ${acceptedCount}`}
          </button>
        </div>
      </div>
    </div>
  );
}
