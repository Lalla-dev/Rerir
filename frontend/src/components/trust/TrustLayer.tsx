import React from 'react';
import { ShieldCheckIcon, DocumentTextIcon, CheckIcon, BugAntIcon, BackwardIcon } from '@heroicons/react/24/outline';
import { HandThumbUpIcon, HandThumbDownIcon } from '@heroicons/react/24/solid';

export interface SourceContext {
  subject?: string;
  quoted_text?: string;
  timestamp?: string;
}

export interface TrustLayerProps {
  confidence: number;
  human_summary?: string;
  confidence_reasons?: string[];
  source_context?: SourceContext;
  onFeedback?: (correction: any, reason: string) => void;
  onUndo?: () => void;
  undoable?: boolean;
}

export function TrustLayer({
  confidence,
  human_summary,
  confidence_reasons = [],
  source_context,
  onFeedback,
  onUndo,
  undoable = false
}: TrustLayerProps) {
  const [showFeedback, setShowFeedback] = React.useState(false);
  const [feedbackReason, setFeedbackReason] = React.useState('');

  const submitFeedback = (type: 'up' | 'down') => {
    if (onFeedback) {
      onFeedback({ type }, feedbackReason);
      setShowFeedback(false);
    }
  };

  return (
    <div className="mt-3 border border-gray-100 rounded-xl bg-white overflow-hidden shadow-sm transition-all text-gray-800">
      {/* Human Summary */}
      {human_summary && (
        <div className="px-4 py-3 bg-gray-50 border-b border-gray-100 font-medium text-[13px] leading-relaxed">
          {human_summary}
        </div>
      )}

      <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Reasoning (Calm) */}
        <div>
          <div className="flex items-center gap-1.5 mb-2 text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
            <ShieldCheckIcon className="w-3.5 h-3.5 text-purple-400" />
            <span>Identified Context</span>
          </div>

          <ul className="space-y-2 mt-3">
            {confidence_reasons.map((r, i) => (
              <li key={i} className="flex items-start gap-2 text-[13px] text-gray-600 leading-relaxed">
                <span className="text-purple-400 mt-1">•</span>
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Source Snippet (Rich Preview) */}
        {source_context && Object.keys(source_context).length > 0 && (
          <div>
            <div className="flex items-center gap-1.5 mb-2 text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
              <DocumentTextIcon className="w-3.5 h-3.5" />
              <span>Source</span>
            </div>
            
            <div className="bg-gray-50/50 rounded-lg p-3 text-[13px] border border-gray-100 relative shadow-sm">
              {source_context.subject && (
                <div className="font-semibold text-gray-900 mb-1.5">{source_context.subject}</div>
              )}
              {source_context.quoted_text && (
                <div className="text-gray-600 border-l-2 border-purple-200 pl-3 my-2 whitespace-pre-wrap italic">
                  "{source_context.quoted_text}"
                </div>
              )}
              {source_context.timestamp && (
                <div className="text-[10px] text-gray-400 mt-2 uppercase">
                  {source_context.timestamp}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Footer / Actions */}
      <div className="px-4 py-2.5 bg-gray-50 flex justify-between items-center text-[12px] border-t border-gray-100">
        <div className="flex gap-2">
          {undoable ? (
            <button 
              onClick={onUndo} 
              className="flex items-center gap-1.5 text-gray-500 hover:text-gray-900 font-medium px-2 py-1 rounded transition-colors"
            >
              <BackwardIcon className="w-3.5 h-3.5" />
              Undo this
            </button>
          ) : (
            <div className="text-gray-400 px-1">Changes can be reversed later.</div>
          )}
        </div>
        
        <div className="flex items-center gap-1">
          <button 
            onClick={() => setShowFeedback(!showFeedback)}
            className="p-1.5 hover:bg-gray-200 rounded text-gray-400 hover:text-gray-700 transition-colors"
            title="Looks good"
          >
            <HandThumbUpIcon className="w-3.5 h-3.5" />
          </button>
          <button 
            onClick={() => setShowFeedback(!showFeedback)}
            className="p-1.5 hover:bg-gray-200 rounded text-gray-400 hover:text-gray-700 transition-colors"
            title="Needs adjustment"
          >
            <HandThumbDownIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Minimal Feedback */}
      {showFeedback && (
        <div className="p-3 bg-white border-t border-gray-100 flex flex-col gap-2">
          <input 
            type="text" 
            placeholder="What should I know?" 
            className="text-[13px] px-3 py-2 border border-gray-200 rounded-md text-gray-800 w-full focus:ring-2 focus:ring-purple-100 focus:border-purple-300 outline-none transition-all shadow-sm"
            value={feedbackReason}
            onChange={(e) => setFeedbackReason(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submitFeedback('down')}
            autoFocus
          />
        </div>
      )}
    </div>
  );
}
