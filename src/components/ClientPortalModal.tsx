import React from 'react';
import {
  Building2,
  CheckCircle2,
  Droplets,
  KeyRound,
  Layers,
  Leaf,
  Lock,
  MapPin,
  Sprout,
  X,
} from 'lucide-react';
import { ClientTenant, UserRole } from '../types/schema';

interface ClientPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  clients: ClientTenant[];
  activeClientId: string;
  userRole: UserRole;
  onSelectClient: (clientId: string) => void;
  isDark: boolean;
}

export const ClientPortalModal: React.FC<ClientPortalModalProps> = ({
  isOpen,
  onClose,
  clients,
  activeClientId,
  userRole,
  onSelectClient,
  isDark,
}) => {
  if (!isOpen || userRole === 'cliente') return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div
        className={`max-w-3xl w-full max-h-[88vh] overflow-hidden flex flex-col rounded-2xl border shadow-2xl ${
          isDark
            ? 'bg-[#0b131e] border-white/10 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className="p-5 border-b border-current/10 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold">
                {userRole === 'admin'
                  ? 'Auditoria Multi-Tenant (Administração Solo & Cia)'
                  : 'Carteira de Clientes do Consultor'}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Ao selecionar um cliente, 100% do cache local é limpo e somente os laudos do{' '}
                <code>client_id</code> autorizado são carregados da API privada.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" />
            <span>Clientes Permitidos na sua Sessão ({clients.length})</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {clients.map((client) => {
              const isActive = activeClientId === client.id;
              return (
                <button
                  key={client.id}
                  onClick={() => {
                    onSelectClient(client.id);
                    onClose();
                  }}
                  className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                    isActive
                      ? 'bg-emerald-500/15 border-emerald-500 ring-1 ring-emerald-500/40'
                      : isDark
                      ? 'bg-[#0e1726]/90 border-white/[0.08] hover:border-emerald-500/40'
                      : 'bg-slate-50 border-slate-200 hover:border-emerald-500/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="font-bold text-sm leading-tight">{client.nome}</div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5">
                          <MapPin className="w-3 h-3 text-cyan-400" />
                          <span>{client.municipioBase}</span>
                        </div>
                      </div>
                    </div>
                    {isActive && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950">
                        <CheckCircle2 className="w-3 h-3" /> Ativo
                      </span>
                    )}
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-current/10 flex flex-wrap gap-1.5 tabular-nums text-[10px]">
                    {client.countsByType['PECÍOLO'] > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400">
                        <Sprout className="w-3 h-3" /> Pecíolo: {client.countsByType['PECÍOLO']}
                      </span>
                    )}
                    {client.countsByType.FOLHA > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400">
                        <Leaf className="w-3 h-3" /> Folha: {client.countsByType.FOLHA}
                      </span>
                    )}
                    {client.countsByType.SOLO > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-400">
                        <Layers className="w-3 h-3" /> Solo: {client.countsByType.SOLO}
                      </span>
                    )}
                    {client.countsByType['SOLUÇÃO'] > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-400">
                        <Droplets className="w-3 h-3" /> Solução: {client.countsByType['SOLUÇÃO']}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
