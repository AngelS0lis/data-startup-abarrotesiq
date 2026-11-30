import React, { useState } from 'react';
import {
  KeyRound,
  LogIn,
  LogOut,
  X,
  AlertCircle,
  Lock,
  Eye,
  EyeOff
} from 'lucide-react';
import { usePOS } from '../context/POSContext';
import { soundEffects } from '../utils/audio';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'switch';
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose
}) => {
  const {
    currentUser,
    users,
    switchUser,
    masterLogout,
    settings
  } = usePOS();

  const [selectedUserId, setSelectedUserId] = useState<string>(
    currentUser?.id || (users.length > 0 ? users[0].id : '')
  );
  const [pinInput, setPinInput] = useState<string>('');
  const [showPin, setShowPin] = useState<boolean>(false);
  const [loginError, setLoginError] = useState<string>('');

  if (!isOpen) return null;

  const selectedUser = users.find((u) => u.id === selectedUserId);

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');

    if (!selectedUserId) {
      setLoginError('Selecciona el turno correspondiente.');
      return;
    }

    if (!pinInput.trim()) {
      setLoginError('Ingresa la clave del turno.');
      return;
    }

    const result = switchUser(selectedUserId, pinInput);
    if (result.success) {
      if (settings.soundEnabled) soundEffects.cashSuccess();
      setPinInput('');
      onClose();
    } else {
      if (settings.soundEnabled) soundEffects.error();
      setLoginError(result.error || 'Clave incorrecta.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div
        id="auth-modal-container"
        className="bg-white dark:bg-slate-900 w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Modal Header */}
        <div
          style={{ backgroundColor: 'var(--header-bg-color, #0f172a)' }}
          className="text-white px-5 py-4 flex items-center justify-between border-b border-white/10 transition-colors duration-200"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-400 flex items-center justify-center text-white shadow-md shadow-emerald-950/40">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-black text-base sm:text-lg leading-tight">
                Acceso de Personal y Turnos
              </h2>
              <p className="text-xs text-slate-400">
                Cambio de turno en mostrador y bloqueo de sesión
              </p>
            </div>
          </div>

          {currentUser && (
            <button
              type="button"
              id="auth-modal-close-btn"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              title="Cerrar ventana"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Current Active Session Bar */}
        {currentUser ? (
          <div className="bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-800/80 px-4 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-xl shrink-0">{currentUser.emoji || '👤'}</span>
              <div className="truncate">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    {currentUser.name}
                  </span>
                  <span
                    className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-md uppercase tracking-wider ${
                      currentUser.role === 'admin'
                        ? 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 border border-purple-200 dark:border-purple-800'
                        : 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                    }`}
                  >
                    {currentUser.role === 'admin' ? 'Administración' : 'Mostrador'}
                  </span>
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                  Turno activo actual
                </span>
              </div>
            </div>

            <button
              type="button"
              id="auth-btn-logout-session"
              onClick={() => {
                onClose();
                masterLogout();
              }}
              className="px-2.5 py-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/80 rounded-lg border border-rose-200 dark:border-rose-900 flex items-center gap-1 transition-colors cursor-pointer shrink-0"
              title="Cerrar sesión completa del sistema"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Cerrar Sesión</span>
            </button>
          </div>
        ) : (
          <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/80 px-4 py-2 text-xs font-medium text-amber-900 dark:text-amber-300 flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Selecciona tu turno e ingresa tu clave para operar la caja.</span>
          </div>
        )}

        {/* Shift Selection & PIN Verification */}
        <div className="p-5 sm:p-6 space-y-4">
          {loginError && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-xl text-rose-800 dark:text-rose-300 text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{loginError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
              Selecciona el turno o perfil:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {users.map((user) => {
                const isSelected = selectedUserId === user.id;
                return (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => {
                      setSelectedUserId(user.id);
                      setLoginError('');
                      setPinInput('');
                    }}
                    className={`p-3 rounded-xl border text-left flex flex-col items-center justify-center transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 dark:border-emerald-600 shadow-xs ring-2 ring-emerald-500/20'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <span className="text-3xl mb-1">{user.emoji || '👤'}</span>
                    <span className="font-bold text-xs text-slate-900 dark:text-slate-100 text-center line-clamp-1">
                      {user.name}
                    </span>
                    <span
                      className={`mt-1.5 text-[9px] font-extrabold px-1.5 py-0.2 rounded-full uppercase tracking-wider ${
                        user.role === 'admin'
                          ? 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200'
                          : 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200'
                      }`}
                    >
                      {user.role === 'admin' ? 'Encargada' : 'Mostrador'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleLoginSubmit} className="space-y-4 pt-1">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  PIN de Acceso:
                </label>
                {selectedUser && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Perfil: <strong className="text-slate-700 dark:text-slate-200">{selectedUser.name}</strong>
                  </span>
                )}
              </div>

              <div className="relative">
                <KeyRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={4}
                  id="auth-input-pin"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="Ingresa tu PIN"
                  autoFocus
                  className="w-full pl-9 pr-10 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-mono tracking-widest font-bold focus:ring-2 focus:ring-emerald-500 outline-hidden"
                />
                <button
                  type="button"
                  onClick={() => setShowPin(!showPin)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              id="auth-btn-submit-login"
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm flex items-center justify-center gap-2 shadow-md shadow-emerald-900/20 transition-all cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Cambiar de Turno</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
