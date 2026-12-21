import React, { useState } from 'react';
import { MessageSquareText, Send } from 'lucide-react';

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
      className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-2xl shadow-[0_1px_2px_rgba(23,59,51,0.05)] px-4 sm:px-5 py-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-4"
    >
      <div className="flex items-center space-x-3 shrink-0 sm:pr-4 sm:border-r sm:border-[#E8E0D0]">
        <div className="w-8 h-8 rounded-[10px] bg-[#FAF6EF] border border-[#E8E0D0] text-[#6B7A74] flex items-center justify-center shrink-0">
          <MessageSquareText className="w-4 h-4" strokeWidth={1.5} />
        </div>
        <div className="leading-tight">
          <div className="text-[13px] font-medium text-[#173B33]">Asistente IA</div>
          <div className="text-xs text-[#6B7A74]">Ganadero</div>
        </div>
      </div>

      <div className="flex-1 flex items-center gap-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] p-1 pl-3">
        <input
          type="text"
          maxLength={400}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Pregunta sobre tu hato"
          aria-label="Pregunta sobre tu hato"
          className="flex-1 bg-transparent text-[13px] text-[#173B33] placeholder-[#6B7A74] focus:outline-none min-w-0"
        />
        <button
          type="submit"
          aria-label="Enviar consulta al Asistente IA"
          className="w-8 h-8 rounded-[8px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] flex items-center justify-center transition-colors shrink-0"
        >
          <Send className="w-4 h-4" strokeWidth={1.5} />
        </button>
      </div>
    </form>
  );
};
