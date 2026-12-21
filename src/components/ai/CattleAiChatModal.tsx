import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  MessageSquareText, 
  Send, 
  Bot, 
  User, 
  TrendingUp, 
  AlertTriangle, 
  Milk,
  ArrowRight,
  Globe,
  Building2,
  Zap,
  BookOpen,
  Mic,
  MicOff,
  ShieldCheck,
  Check
} from 'lucide-react';
import type { AiMessage, AiMode } from '../../types/ai';
import { AI_LOCAL_ONLY_STORAGE_KEY, AiAssistantService } from '../../services/aiAssistant';
import { db } from '../../db';
import { saveEntityWithOutbox } from '../../db/mutations';
import {
  detectDataInconsistencies,
  detectMilkDropAnomalies,
  parseVoiceCommandToDraft,
  type VoiceActionDraft,
} from '../../services/herdIntelligenceService';
import { computeWeightMetrics } from '../../services/productionAnalytics';
import { generateId } from '../../utils/id';

interface CattleAiChatModalProps {
  farmId?: string;
  initialPrompt?: string;
  onClose: () => void;
  onNavigateToTab?: (tab: string) => void;
}

function renderFormattedAiText(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*\n]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });
}

export const CattleAiChatModal: React.FC<CattleAiChatModalProps> = ({
  farmId = 'all',
  initialPrompt,
  onClose,
  onNavigateToTab
}) => {
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [inputPrompt, setInputPrompt] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [aiMode, setAiMode] = useState<AiMode>('auto');
  const [isListening, setIsListening] = useState(false);
  const [localOnlyAi, setLocalOnlyAi] = useState<boolean>(() => {
    try {
      return localStorage.getItem(AI_LOCAL_ONLY_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [voiceDraft, setVoiceDraft] = useState<VoiceActionDraft | null>(null);
  const [draftStatusMsg, setDraftStatusMsg] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Initial welcome message from AI (or direct prompt from bottom bar)
  useEffect(() => {
    async function loadWelcome() {
      setIsTyping(true);
      const query = initialPrompt?.trim() || 'hola';
      const initial = await AiAssistantService.queryAssistant(query, 'auto', farmId);
      setMessages([initial]);
      setIsTyping(false);
    }
    loadWelcome();
  }, [farmId, initialPrompt]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  const handleSend = async (textToSend?: string) => {
    const text = textToSend || inputPrompt;
    if (!text.trim() || isTyping) return;

    const userMsg: AiMessage = {
      id: 'usr_' + Date.now(),
      sender: 'user',
      text: text.trim(),
      timestamp: Date.now()
    };

    setMessages(prev => [...prev, userMsg]);
    setInputPrompt('');
    setIsTyping(true);

    try {
      const response = await AiAssistantService.queryAssistant(text, aiMode, farmId);
      setMessages(prev => [...prev, response]);
    } catch (err) {
      setMessages(prev => [
        ...prev,
        {
          id: 'err_' + Date.now(),
          sender: 'assistant',
          text: 'Disculpa, ocurrió un error procesando tu consulta.',
          timestamp: Date.now()
        }
      ]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleRunHerdAudit = async () => {
    setIsTyping(true);
    try {
      const isScoped = farmId !== 'all';
      const [animals, milkings, weights, reproEvents] = await Promise.all([
        isScoped ? db.animals.where('farmId').equals(farmId).toArray() : db.animals.toArray(),
        isScoped ? db.milkingRecords.where('farmId').equals(farmId).toArray() : db.milkingRecords.toArray(),
        isScoped ? db.weightRecords.where('farmId').equals(farmId).toArray() : db.weightRecords.toArray(),
        isScoped ? db.reproductionEvents.where('farmId').equals(farmId).toArray() : db.reproductionEvents.toArray(),
      ]);

      const activeAnimals = animals.filter(a => !a.deletedAt && a.status === 'active');
      const milkDrops = detectMilkDropAnomalies(activeAnimals, milkings);
      const inconsistencies = detectDataInconsistencies(activeAnimals, weights, reproEvents);

      const lines: string[] = [];
      if (milkDrops.length === 0 && inconsistencies.length === 0) {
        lines.push('No se detectaron caídas bruscas de leche (>=20%) ni inconsistencias en fechas, pesos o servicios.');
      } else {
        if (milkDrops.length > 0) {
          lines.push('Anomalías en producción de leche:');
          milkDrops.slice(0, 4).forEach(d =>
            lines.push(`• ${d.earTagCode}: bajó -${d.dropPct}% (${d.latestLiters} L vs prom. ${d.baselineLiters} L el ${d.latestDate})`)
          );
        }
        if (inconsistencies.length > 0) {
          lines.push('Inconsistencias y alertas operativas:');
          inconsistencies.slice(0, 5).forEach(inc => lines.push(`• ${inc.title}: ${inc.detail}`));
        }
      }
      lines.push('');
      lines.push('Nota: Esta auditoría es orientativa y requiere validación humana o médico-veterinaria antes de aplicar tratamientos o descartes.');

      setMessages(prev => [
        ...prev,
        {
          id: 'aud_' + Date.now(),
          sender: 'assistant',
          mode: 'farm_local',
          text: lines.join('\n'),
          timestamp: Date.now(),
          dataCard: {
            type: 'financial_summary',
            title: 'Auditoría Automática del Hato (0 consumo IA)',
            metrics: [
              { label: 'Caídas Leche', value: String(milkDrops.length) },
              { label: 'Inconsist.', value: String(inconsistencies.length) },
              { label: 'Animales', value: String(activeAnimals.length) },
            ],
          },
        },
      ]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleVoiceOrDraftParse = async (overrideText?: string) => {
    const isScoped = farmId !== 'all';
    const animals = (
      isScoped ? await db.animals.where('farmId').equals(farmId).toArray() : await db.animals.toArray()
    ).filter(a => !a.deletedAt && a.status === 'active');

    if (overrideText !== undefined) {
      setVoiceDraft(parseVoiceCommandToDraft(overrideText, animals));
      setDraftStatusMsg(null);
      return;
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: any; webkitSpeechRecognition?: any }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: any }).webkitSpeechRecognition;

    if (!SpeechRec) {
      const sample = inputPrompt.trim() || `ordeño ${animals[0]?.earTagCode || 'HLP-101'} 18.5 litros mañana`;
      setInputPrompt(sample);
      setVoiceDraft(parseVoiceCommandToDraft(sample, animals));
      setDraftStatusMsg('Dictado por texto listo (este navegador no expone micrófono Web Speech). Confirma o edita antes de guardar.');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'es-CO';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      setIsListening(true);
      rec.onresult = (evt: any) => {
        const spoken = evt?.results?.[0]?.[0]?.transcript || '';
        setInputPrompt(spoken);
        setVoiceDraft(parseVoiceCommandToDraft(spoken, animals));
        setIsListening(false);
      };
      rec.onerror = () => {
        setIsListening(false);
        const fallbackText = inputPrompt.trim() || `pesaje ${animals[0]?.earTagCode || 'HLP-101'} 450 kilos`;
        setVoiceDraft(parseVoiceCommandToDraft(fallbackText, animals));
      };
      rec.onend = () => setIsListening(false);
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleConfirmVoiceDraft = async () => {
    if (!voiceDraft || !voiceDraft.animalId) return;
    const animal = await db.animals.get(voiceDraft.animalId);
    if (!animal) return;
    const todayStr = new Date().toISOString().split('T')[0];
    const now = Date.now();

    if (voiceDraft.kind === 'milking' && voiceDraft.numericValue) {
      await saveEntityWithOutbox(db.milkingRecords, 'milking', 'create', {
        id: generateId('mlk'),
        farmId: animal.farmId,
        animalId: animal.id,
        date: todayStr,
        shift: voiceDraft.shift || 'AM',
        liters: voiceDraft.numericValue,
        notes: `Dictado confirmado: "${voiceDraft.transcript}"`,
        createdAt: now,
      });
      setDraftStatusMsg(`Ordeño guardado para ${animal.earTagCode}: ${voiceDraft.numericValue} L.`);
      setVoiceDraft(null);
    } else if (voiceDraft.kind === 'weight' && voiceDraft.numericValue) {
      const prev = await db.weightRecords.where('animalId').equals(animal.id).toArray();
      const metrics = computeWeightMetrics(
        [
          ...prev,
          {
            id: 'tmp',
            farmId: animal.farmId,
            animalId: animal.id,
            date: todayStr,
            weightKg: voiceDraft.numericValue,
            source: 'manual',
            createdAt: now,
          },
        ],
        animal.targetSaleWeightKg
      );
      await saveEntityWithOutbox(db.weightRecords, 'weight', 'create', {
        id: generateId('wgt'),
        farmId: animal.farmId,
        animalId: animal.id,
        date: todayStr,
        weightKg: voiceDraft.numericValue,
        averageDailyGainKg: metrics.points[metrics.points.length - 1]?.adgKg,
        source: 'manual',
        notes: `Dictado confirmado: "${voiceDraft.transcript}"`,
        createdAt: now,
      });
      await saveEntityWithOutbox(db.animals, 'animal', 'update', {
        ...animal,
        currentWeightKg: voiceDraft.numericValue,
        updatedAt: now,
        version: (animal.version || 1) + 1,
      });
      setDraftStatusMsg(`Pesaje guardado para ${animal.earTagCode}: ${voiceDraft.numericValue} kg.`);
      setVoiceDraft(null);
    } else if (voiceDraft.kind === 'heat') {
      await saveEntityWithOutbox(db.reproductionEvents, 'reproduction', 'create', {
        id: generateId('rep'),
        farmId: animal.farmId,
        animalId: animal.id,
        eventType: 'heat',
        date: todayStr,
        notes: `Dictado confirmado: "${voiceDraft.transcript}"`,
        createdAt: now,
        updatedAt: now,
      });
      setDraftStatusMsg(`Celo registrado para ${animal.earTagCode}.`);
      setVoiceDraft(null);
    }
  };

  const localQuickQuestions = [
    '¿Qué vacas debo secar esta semana?',
    '¿Cuál es el costo real por litro de leche?',
    '¿Cómo va la ganancia de peso en ceba?',
    '¿Cuántos partos hay en los próximos 30 días?'
  ];

  const externalQuickQuestions = [
    'Protocolo IATF con DIB y cipionato',
    'Dosis de Oxitetraciclina L.A. y retiro',
    'Manejo agronómico de pasto Brachiaria',
    'Calostrado neonatal y diarrea en terneros',
    'Cruzamiento Girolando vs F1 Angus'
  ];

  const currentSuggestions = 
    aiMode === 'farm_local' 
      ? localQuickQuestions 
      : aiMode === 'external_consultant' 
      ? externalQuickQuestions 
      : [...localQuickQuestions.slice(0, 2), ...externalQuickQuestions.slice(0, 2)];

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-gray-100 overflow-hidden flex flex-col h-[85vh]">
        
        {/* Header */}
        <div className="px-6 py-4 bg-[#0F3D36] text-[#FFFDF9] flex items-center justify-between border-b border-[#0B2F2A]">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center border border-white/15">
              <MessageSquareText className="w-5 h-5 text-[#C5D9A3]" strokeWidth={1.5} />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="font-display text-base font-medium tracking-tight">Asistente IA ganadero</h2>
                <span className="text-[11px] font-mono text-[#B5CEC3]">
                  Local + global
                </span>
              </div>
              <p className="text-xs text-[#D4E3DC]">
                Consulta tu hato local o haz preguntas sobre zootecnia, fármacos y pasturas
              </p>
            </div>
          </div>

          <button 
            onClick={onClose}
            className="p-1.5 rounded-[10px] hover:bg-white/15 text-[#D4E3DC] hover:text-white transition-colors"
          >
            <X className="w-5 h-5" strokeWidth={1.5} />
          </button>
        </div>

        {/* Mode Selector Bar */}
        <div className="bg-amber-50/80 border-b border-amber-200 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-amber-950">
          <span>
            Privacidad IA: solo se envían métricas numéricas agregadas (sin nombres ni correos). No escribas datos personales.
          </span>
          <label className="inline-flex items-center gap-1.5 font-bold cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={localOnlyAi}
              onChange={(e) => {
                const next = e.target.checked;
                setLocalOnlyAi(next);
                try {
                  localStorage.setItem(AI_LOCAL_ONLY_STORAGE_KEY, next ? '1' : '0');
                } catch {
                  // ignore storage errors
                }
              }}
              className="rounded border-amber-400 text-[#0F3D36]"
            />
            <span>Modo 100% local (sin nube IA)</span>
          </label>
        </div>

        <div className="bg-[#FAF6EF] border-b border-[#E8E0D0] px-4 py-2 flex items-center justify-between text-xs">
          <span className="font-medium text-[#6B7A74] text-xs">
            Modo de consulta
          </span>

          <div className="flex items-center space-x-1 bg-[#FFFDF9] p-1 rounded-[10px] border border-[#E8E0D0]">
            <button
              onClick={() => setAiMode('auto')}
              className={`px-2.5 py-1 rounded-[8px] font-medium flex items-center space-x-1 transition-colors ${
                aiMode === 'auto'
                  ? 'bg-[#0F3D36] text-[#FFFDF9]'
                  : 'text-[#6B7A74] hover:text-[#173B33]'
              }`}
            >
              <Zap className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Automático</span>
            </button>

            <button
              onClick={() => setAiMode('farm_local')}
              className={`px-2.5 py-1 rounded-[8px] font-medium flex items-center space-x-1 transition-colors ${
                aiMode === 'farm_local'
                  ? 'bg-[#0F3D36] text-[#FFFDF9]'
                  : 'text-[#6B7A74] hover:text-[#173B33]'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Mi finca (local)</span>
            </button>

            <button
              onClick={() => setAiMode('external_consultant')}
              className={`px-2.5 py-1 rounded-[8px] font-medium flex items-center space-x-1 transition-colors ${
                aiMode === 'external_consultant'
                  ? 'bg-[#0F3D36] text-[#FFFDF9]'
                  : 'text-[#6B7A74] hover:text-[#173B33]'
              }`}
            >
              <Globe className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Consultor global</span>
            </button>
          </div>
        </div>

        {/* Phase 4 AI Tools Strip: Audit & Voice Draft */}
        <div className="bg-[#FAF6EF] border-b border-[#E8E0D0] px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRunHerdAudit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[9px] bg-[#0F3D36] text-[#FFFDF9] font-bold"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Auditoría IA del Hato</span>
            </button>
            <button
              type="button"
              onClick={() => handleVoiceOrDraftParse(inputPrompt.trim() ? inputPrompt : undefined)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] font-medium border transition-colors ${
                isListening
                  ? 'bg-[#C8602F] text-[#FFFDF9] border-[#C8602F]'
                  : 'bg-[#FFFDF9] text-[#173B33] border-[#E8E0D0]'
              }`}
            >
              {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-[#C8602F]" />}
              <span>{isListening ? 'Escuchando...' : 'Dictado por Voz'}</span>
            </button>
          </div>
          <span className="text-[10px] text-[#6B7A74]">Ningún registro se guarda sin tu confirmación</span>
        </div>

        {/* Message Stream */}
        <div className="p-6 flex-1 overflow-y-auto space-y-4 bg-gray-50/50">
          {messages.map(msg => (
            <div 
              key={msg.id}
              className={`flex items-start space-x-3 ${msg.sender === 'user' ? 'flex-row-reverse space-x-reverse' : ''}`}
            >
              {/* Avatar */}
              <div className={`w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 ${
                msg.sender === 'user' 
                  ? 'bg-[#173B33] text-[#FFFDF9]' 
                  : msg.mode === 'external_consultant'
                  ? 'bg-[#486859] text-[#FFFDF9]'
                  : 'bg-[#0F3D36] text-[#FFFDF9]'
              }`}>
                {msg.sender === 'user' ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
              </div>

              {/* Message Bubble */}
              <div className={`max-w-[85%] rounded-2xl p-4 text-xs space-y-3 ${
                msg.sender === 'user'
                  ? 'bg-ranch-600 text-white font-medium shadow-xs'
                  : 'bg-white text-gray-800 border border-gray-200 shadow-xs'
              }`}>
                {msg.sender === 'assistant' && msg.mode && (
                  <div className="flex items-center space-x-1.5 pb-2 border-b border-gray-100">
                    {msg.mode === 'external_consultant' ? (
                      <span className="inline-flex items-center text-[10px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                        <Globe className="w-3 h-3 mr-1" /> Conocimiento Externo / Zootecnia Global
                      </span>
                    ) : (
                      <span className="inline-flex items-center text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                        <Building2 className="w-3 h-3 mr-1" /> Base de Datos de Mi Hato (Local)
                      </span>
                    )}
                  </div>
                )}

                <div className="whitespace-pre-line leading-relaxed">
                  {renderFormattedAiText(msg.text)}
                </div>

                {/* Structured Interactive Data Card */}
                {msg.dataCard && (
                  <div className={`p-3.5 rounded-xl border space-y-2 mt-2 ${
                    msg.dataCard.type === 'external_reference'
                      ? 'bg-blue-50/70 border-blue-200'
                      : 'bg-emerald-50/70 border-emerald-200'
                  }`}>
                    <div className="flex items-center justify-between">
                      <span className={`font-medium text-xs ${
                        msg.dataCard.type === 'external_reference' ? 'text-blue-900' : 'text-emerald-900'
                      }`}>
                        {msg.dataCard.title}
                      </span>
                      {msg.dataCard.type === 'external_reference' ? (
                        <BookOpen className="w-3.5 h-3.5 text-blue-600" />
                      ) : (
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1 border-t border-emerald-200/50">
                      {msg.dataCard.metrics.map((m, idx) => (
                        <div key={idx} className="bg-white/80 p-2 rounded-lg text-center shadow-2xs">
                          <span className="text-gray-500 block text-[11px] font-medium truncate">
                            {m.label}
                          </span>
                          <span className="font-semibold text-gray-900 text-xs mt-0.5 block truncate">
                            {m.value}
                          </span>
                        </div>
                      ))}
                    </div>

                    {msg.dataCard.actionLabel && (
                      <button
                        onClick={() => {
                          onClose();
                          if (onNavigateToTab) {
                            if (msg.dataCard?.type === 'reproduction_alert') onNavigateToTab('reproduction');
                            else if (msg.dataCard?.type === 'financial_summary') onNavigateToTab('finance');
                            else if (msg.dataCard?.type === 'weight_gain_analysis') onNavigateToTab('weights');
                          }
                        }}
                        className={`w-full py-1.5 px-3 rounded-lg font-bold text-[11px] flex items-center justify-center space-x-1 transition-colors ${
                          msg.dataCard.type === 'external_reference'
                            ? 'bg-blue-600 hover:bg-blue-700 text-white'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        }`}
                      >
                        <span>{msg.dataCard.actionLabel}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}

          {isTyping && (
            <div className="flex items-center space-x-2 text-gray-400 text-xs italic">
              <Bot className="w-4 h-4 animate-spin text-ranch-600" />
              <span>El Asistente está procesando la consulta...</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Structured Voice Draft Card */}
        {(voiceDraft || draftStatusMsg) && (
          <div className="px-4 py-2.5 bg-[#EEF4E3] border-t border-[#C5D9A3] text-xs space-y-2">
            {draftStatusMsg && (
              <div className="font-bold text-[#2F5D3A] flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" />
                <span>{draftStatusMsg}</span>
              </div>
            )}
            {voiceDraft && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-[#173B33] block">{voiceDraft.summary}</span>
                  <span className="text-[11px] text-[#6B7A74]">
                    Confianza: {voiceDraft.confidence === 'high' ? 'Alta' : 'Baja (revisar antes de guardar)'}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {voiceDraft.animalId &&
                    (voiceDraft.kind === 'heat' || (voiceDraft.numericValue && voiceDraft.numericValue > 0)) && (
                      <button
                        type="button"
                        onClick={handleConfirmVoiceDraft}
                        className="px-3 py-1.5 rounded-[8px] bg-[#0F3D36] text-[#FFFDF9] font-bold"
                      >
                        Confirmar y Guardar
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => setVoiceDraft(null)}
                    className="px-2.5 py-1.5 rounded-[8px] bg-[#FFFDF9] border border-[#E8E0D0] text-[#6B7A74] font-semibold"
                  >
                    Descartar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Suggested Quick Questions */}
        <div className="p-3 bg-white border-t border-gray-100 flex items-center space-x-2 overflow-x-auto text-[11px]">
          <span className="font-bold text-gray-400 shrink-0 text-[10px] uppercase">Sugerencias:</span>
          {currentSuggestions.map((q, idx) => (
            <button
              key={idx}
              onClick={() => handleSend(q)}
              className="px-2.5 py-1 rounded-full bg-gray-100 hover:bg-ranch-50 text-gray-700 hover:text-ranch-800 border border-gray-200 shrink-0 transition-colors font-medium"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Input Bar */}
        <div className="p-4 bg-[#FFFDF9] border-t border-[#E8E0D0] space-y-1.5">
          <div className="flex items-center space-x-3">
            <input
              type="text"
              maxLength={400}
              value={inputPrompt}
              onChange={e => setInputPrompt(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSend()}
              placeholder={
                aiMode === 'external_consultant'
                  ? "Pregunta sobre fármacos, protocolos IATF, pasturas o nutrición..."
                  : aiMode === 'farm_local'
                  ? "Pregunta sobre tus vacas, partos, secados o finanzas de la finca..."
                  : "Haz cualquier pregunta sobre tu finca o zootecnia general..."
              }
              className="flex-1 px-4 py-2.5 text-xs bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] focus:outline-none focus:border-[#0F3D36] focus:bg-[#FFFDF9] transition-colors text-[#173B33]"
            />

            <button
              onClick={() => handleSend()}
              disabled={!inputPrompt.trim() || isTyping}
              className="p-2.5 bg-[#C8602F] hover:bg-[#B15226] disabled:opacity-40 text-white rounded-xl shadow-xs transition-colors"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center justify-between text-[10px] text-[#6B7A74] px-1">
            <span>Respuestas técnicas ganaderas · Máx. 400 caracteres</span>
            <span className="tabular-nums">{inputPrompt.length}/400</span>
          </div>
        </div>

      </div>
    </div>
  );
};
