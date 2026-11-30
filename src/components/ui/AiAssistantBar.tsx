import React, { useState } from 'react';
import { Sparkles, Send } from 'lucide-react';

interface AiAssistantBarProps {
  onSubmitPrompt: (prompt: string) => void;
}

export const AiAssistantBar: React.FC<AiAssistantBarProps> = ({ onSubmitPrompt }) => {
  const [prompt, setPrompt] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    onSubmitPrompt(trimmed);
    setPrompt('');
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] shadow-[0_2px_8px_rgba(0,0,0,0.05)] px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-4"
    >
      <div className="flex items-center space-x-3 shrink-0 sm:pr-4 sm:border-r sm:border-[#E8E0D0]">
        <div className="w-9 h-9 rounded-xl bg-[#F9E6DD] text-[#C8602F] flex items-center justify-center shrink-0">
          <Sparkles className="w-4 h-4" strokeWidth={1.8} />
        </div>
        <div className="leading-tight">
          <div className="text-[13px] font-bold text-[#173B33]">Asistente IA</div>
          <div className="text-[13px] font-bold text-[#173B33]">Ganadero</div>
        </div>
      </div>

      <div className="flex-1 flex items-center gap-2.5 bg-[#EEF4E3] border border-[#DCE6CA] rounded-[12px] p-1.5 pl-3.5">
        <input
          type="text"
          maxLength={400}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Pregúntale a MUUMORIA sobre tu hato..."
          aria-label="Pregúntale a MUUMORIA sobre tu hato"
          className="flex-1 bg-transparent text-[13px] text-[#173B33] placeholder-[#5F7268] focus:outline-none min-w-0"
        />
        <button
          type="submit"
          aria-label="Enviar consulta al Asistente IA"
          className="w-9 h-9 rounded-[10px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] flex items-center justify-center transition-colors shrink-0 shadow-2xs"
        >
          <Send className="w-4 h-4" strokeWidth={1.8} />
        </button>
      </div>
    </form>
  );
};
