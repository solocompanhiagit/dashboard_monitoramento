import React, { useState } from 'react';
import {
  Building2,
  FlaskConical,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { AuthSession } from '../types/schema';
import { apiLogin } from '../services/apiClient';

interface LoginScreenProps {
  onAuthenticated: (session: AuthSession) => void;
  isDark: boolean;
}

const DEMO_ACCOUNTS = [
  {
    label: 'Perfil Produtor A • Completo',
    detail: '4 matrizes (Pecíolo, Folha, Solo, Solução) • sem seletor de terceiros',
    identifier: 'PRODUTOR-01',
    pass: 'produtor2026',
    roleTag: 'cliente',
    icon: Building2,
  },
  {
    label: 'Perfil Produtor B • Somente Solo',
    detail: '1 matriz ativa (valida estados vazios sem NaN)',
    identifier: 'PRODUTOR-SOLO',
    pass: 'solo2026',
    roleTag: 'cliente',
    icon: Layers,
  },
  {
    label: 'Consultor Técnico • Carteira',
    detail: 'Seletor restrito aos 3 produtores autorizados',
    identifier: 'CONSULTOR-01',
    pass: 'consultor2026',
    roleTag: 'consultor',
    icon: Users,
  },
  {
    label: 'Administração • Solo & Companhia',
    detail: 'Acesso global + auditoria ETL e upload .xlsx',
    identifier: 'ADMIN-LAB',
    pass: 'admin2026',
    roleTag: 'admin',
    icon: ShieldCheck,
  },
];

export const LoginScreen: React.FC<LoginScreenProps> = ({ onAuthenticated, isDark }) => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submitCredentials = async (idValue: string, passValue: string) => {
    setError(null);
    setLoading(true);
    try {
      const session = await apiLogin(idValue, passValue);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao autenticar.');
    } finally {
      setLoading(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitCredentials(identifier, password);
  };

  return (
    <div
      className={`min-h-screen flex items-center justify-center p-4 transition-colors ${
        isDark ? 'bg-[#070d12] text-slate-100' : 'bg-[#f8fafc] text-slate-900'
      }`}
    >
      <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 6 cols: Login Form */}
        <div
          className={`lg:col-span-6 p-7 rounded-2xl border flex flex-col justify-between ${
            isDark
              ? 'bg-[#0e1726]/90 border-white/[0.08]'
              : 'bg-white border-slate-200 shadow-sm'
          }`}
        >
          <div>
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                <FlaskConical className="w-5 h-5 text-emerald-500" />
              </div>
              <div>
                <div className="text-sm font-bold tracking-tight">
                  Laboratório Solo & Companhia
                </div>
                <div className="text-xs text-slate-400">
                  Portal Multi-Tenant de Monitoramento Agronômico
                </div>
              </div>
            </div>

            <h1 className="text-xl font-bold tracking-tight mb-1">Acesso Seguro aos Laudos</h1>
            <p className="text-xs text-slate-400 mb-6 leading-relaxed">
              Cada cliente recebe exclusivamente os dados de suas propriedades via API autenticada
              com isolamento por <code className="text-emerald-400">client_id</code>.
            </p>

            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                  E-mail ou Código de Acesso
                </label>
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="ex.: PRODUTOR-01 ou email@produtor..."
                  required
                  className={`w-full px-3.5 py-2.5 rounded-xl text-sm border outline-none transition ${
                    isDark
                      ? 'bg-[#070d12] border-white/[0.1] text-slate-100 focus:border-emerald-500'
                      : 'bg-slate-50 border-slate-300 text-slate-900 focus:border-emerald-600'
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5">Senha</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className={`w-full px-3.5 py-2.5 rounded-xl text-sm border outline-none transition ${
                    isDark
                      ? 'bg-[#070d12] border-white/[0.1] text-slate-100 focus:border-emerald-500'
                      : 'bg-slate-50 border-slate-300 text-slate-900 focus:border-emerald-600'
                  }`}
                />
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300 font-medium">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl text-sm font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Lock className="w-4 h-4" />
                )}
                <span>Entrar no Portal</span>
              </button>
            </form>
          </div>

          <div className="mt-6 pt-4 border-t border-white/[0.06] text-[11px] text-slate-500 flex items-center justify-between">
            <span>Sessão JWT • LGPD Compliant</span>
            <span>(62) 3261-4562</span>
          </div>
        </div>

        {/* Right 6 cols: Quick Profile Verification Access */}
        <div
          className={`lg:col-span-6 p-7 rounded-2xl border flex flex-col justify-between ${
            isDark
              ? 'bg-[#0b131e]/80 border-white/[0.06]'
              : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400 mb-2">
              <KeyRound className="w-3.5 h-3.5" />
              <span>Perfis de Acesso Rápido (Homologação)</span>
            </div>
            <p className="text-xs text-slate-400 mb-4 leading-relaxed">
              Teste o isolamento real no DevTools (aba Network → <code>/api/client-data</code>):
              contas de <strong>cliente</strong> recebem apenas o próprio JSON e não exibem seletor
              de terceiros.
            </p>

            <div className="space-y-2.5">
              {DEMO_ACCOUNTS.map((acc) => {
                const Icon = acc.icon;
                return (
                  <button
                    key={acc.identifier}
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setIdentifier(acc.identifier);
                      setPassword(acc.pass);
                      submitCredentials(acc.identifier, acc.pass);
                    }}
                    className={`w-full text-left p-3.5 rounded-xl border transition cursor-pointer flex items-center justify-between gap-3 ${
                      isDark
                        ? 'bg-[#0e1726]/90 border-white/[0.07] hover:border-emerald-500/50 hover:bg-[#121f33]'
                        : 'bg-white border-slate-200 hover:border-emerald-500/60 shadow-2xs'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-emerald-500/12 text-emerald-400 flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{acc.label}</div>
                        <div className="text-[11px] text-slate-400 truncate">{acc.detail}</div>
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full shrink-0 ${
                        acc.roleTag === 'admin'
                          ? 'bg-cyan-500/15 text-cyan-400'
                          : acc.roleTag === 'consultor'
                          ? 'bg-amber-500/15 text-amber-400'
                          : 'bg-emerald-500/15 text-emerald-400'
                      }`}
                    >
                      {acc.roleTag}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5 text-[11px] text-slate-400 leading-relaxed">
            <strong>Segurança ativa:</strong> Nenhum dado de cliente está embarcado no bundle{' '}
            <code>dist/</code>. Tentativas de forçar outro <code>client_id</code> na API retornam{' '}
            <code>403 Forbidden</code>.
          </div>
        </div>
      </div>
    </div>
  );
};
