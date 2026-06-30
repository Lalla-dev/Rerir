import React, { useState, useRef, useEffect } from 'react';
import type { CaptureRequest, CaptureResponse, CaptureInputType } from '../../services/capture';
import { submitCapture } from '../../services/capture';

interface CaptureBarProps {
  onCaptureProcessed: (response: CaptureResponse) => void;
  onCancel?: () => void;
}

export function CaptureBar({ onCaptureProcessed, onCancel }: CaptureBarProps) {
  const [content, setContent] = useState('');
  const [inputType, setInputType] = useState<CaptureInputType>('typed_note');
  const [hintContact, setHintContact] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-expand textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  }, [content]);

  // Handle Ctrl+Enter to submit
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      handleSubmit();
    }
    if (e.key === 'Escape' && onCancel) {
      onCancel();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData('text');
    // Simple heuristic for type detection
    if (text.includes('From:') && text.includes('Subject:')) {
      setInputType('email');
    } else if (text.match(/\[\d{1,2}:\d{2}\s?(AM|PM)?\]/i)) {
      setInputType('chat_export');
    }
  };

  const handleSubmit = async () => {
    if (!content.trim()) return;
    
    setIsProcessing(true);
    setError(null);
    try {
      const req: CaptureRequest = {
        input_type: inputType,
        content,
        source: 'webapp',
        hint_contact: hintContact || undefined
      };
      const response = await submitCapture(req);
      onCaptureProcessed(response);
      setContent('');
    } catch (err: any) {
      setError(err.response?.data?.detail || err.message || 'Failed to process capture');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden flex flex-col focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-blue-500 transition-all">
      <div className="flex items-center px-3 py-2 bg-gray-50 border-b border-gray-100 gap-2">
        <select 
          className="text-xs bg-transparent border-none text-gray-600 focus:ring-0 font-medium py-1 cursor-pointer"
          value={inputType}
          onChange={(e) => setInputType(e.target.value as CaptureInputType)}
          disabled={isProcessing}
        >
          <option value="typed_note">Note</option>
          <option value="meeting_transcript">Meeting Transcript</option>
          <option value="email">Email</option>
          <option value="chat_export">Chat Export</option>
          <option value="voice_transcript">Voice</option>
        </select>
        <div className="h-4 w-px bg-gray-300"></div>
        <input 
          type="text" 
          placeholder="Contact (optional)" 
          className="text-xs bg-transparent border-none text-gray-600 focus:ring-0 placeholder-gray-400 py-1 flex-1"
          value={hintContact}
          onChange={(e) => setHintContact(e.target.value)}
          disabled={isProcessing}
        />
      </div>
      
      <div className="relative p-3">
        <textarea
          ref={textareaRef}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          placeholder="Type, paste, or drop a file... (Cmd+Enter to submit)"
          className="w-full resize-none border-none outline-none text-sm text-gray-800 placeholder-gray-400 bg-transparent"
          rows={1}
          disabled={isProcessing}
        />
      </div>
      
      <div className="px-3 py-2 flex justify-between items-center bg-gray-50 border-t border-gray-100">
        <div className="text-xs text-red-500 font-medium">
          {error}
        </div>
        <div className="flex gap-2">
          {onCancel && (
            <button 
              onClick={onCancel}
              disabled={isProcessing}
              className="px-3 py-1.5 text-xs font-medium text-gray-600 hover:text-gray-900 transition-colors"
            >
              Cancel
            </button>
          )}
          <button
            onClick={handleSubmit}
            disabled={!content.trim() || isProcessing}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-2 transition-all ${
              !content.trim() || isProcessing 
                ? 'bg-blue-100 text-blue-400 cursor-not-allowed' 
                : 'bg-blue-600 text-white hover:bg-blue-700 shadow-sm'
            }`}
          >
            {isProcessing ? (
              <>
                <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                Processing...
              </>
            ) : (
              'Capture'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
