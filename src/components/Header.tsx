import React, { useEffect, useState } from 'react';
import {
  Store,
  ShoppingCart,
  Boxes,
  BookUser,
  Calculator,
  ReceiptText,
  Volume2,
  VolumeX,
  Settings,
  CircleDollarSign,
  BarChart3,
  Lock,
  Unlock,
  X,
  Eye,
  EyeOff,
  LogIn,
  ArrowUpDown,
  ArrowDownLeft,
  ArrowUpRight,
  Truck,
  Coins,
  CheckCircle2,
  Wifi,
  WifiOff,
  RefreshCw
} from 'lucide-react';
import { usePOS } from '../context/POSContext';
import { soundEffects } from '../utils/audio';

const SUPPLIER_QUICK_REASONS = [
  'Pago proveedor: Bolillo',
  'Pago proveedor: Tortillas',
  'Pago proveedor: Pan',
  'Pago proveedor: Coca-Cola',
  'Pago proveedor: Sabritas',
  'Pago proveedor: Lala',
  'Pago proveedor: Agua / Garrafón',
  'Pago proveedor: Cremería / Queso',
  'Pago proveedor: Fruta y Verdura'
];

const CASH_IN_QUICK_REASONS = [
  'Ingreso de cambio a caja',
  'Efectivo adicional para caja',
  'Ingreso de efectivo'
];

interface HeaderProps {
  onOpenSettings: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onOpenSettings }) => {
  const {
    settings,
    updateSettings,
    activeTab,
    setActiveTab,
    cartTotalCount,
    sales,
    cashShift,
    addCashMovement,
    startNewShift,
    currentUser,
    setIsAuthModalOpen,
    setAuthModalMode,
    verifyAdminOrKioskPin,
    isOnline,
    pendingSyncCount,
    syncStatus,
    syncNow
  } = usePOS();

  const [currentTime, setCurrentTime] = useState<string>('');
  const [isUnlockModalOpen, setIsUnlockModalOpen] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>('');
  const [pinError, setPinError] = useState<string>('');
  const [showUnlockPin, setShowUnlockPin] = useState<boolean>(false);

  // Quick Cash In / Cash Out (Proveedores / Caja) widget modal state
  const [isCashWidgetOpen, setIsCashWidgetOpen] = useState<boolean>(false);
  const [movType, setMovType] = useState<'salida' | 'entrada'>('salida');
  const [movAmount, setMovAmount] = useState<string>('');
  const [movReason, setMovReason] = useState<string>('');
  const [movError, setMovError] = useState<string>('');
  const [movSuccessMsg, setMovSuccessMsg] = useState<string>('');

  const handleSettingsClick = () => {
    if (settings.kioskMode) {
      setPinInput('');
      setPinError('');
      setIsUnlockModalOpen(true);
    } else {
      onOpenSettings();
    }
  };

  const handleVerifyPin = (targetAction: 'exit' | 'settings') => {
    if (verifyAdminOrKioskPin(pinInput)) {
      setPinError('');
      setPinInput('');
      setIsUnlockModalOpen(false);
      soundEffects.cashSuccess();
      if (targetAction === 'exit') {
        updateSettings({ ...settings, kioskMode: false });
      } else {
        onOpenSettings();
      }
    } else {
      setPinError('PIN incorrecto.');
      soundEffects.error();
    }
  };

  useEffect(() => {
    const update = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString('es-MX', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true
        })
      );
    };
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, []);

  // Today's total sales (starts at $0.00 on every new day; only counts sales made today)
  const now = new Date();
  const literalTodayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const todaySales = sales.filter((s) => s.date.startsWith(literalTodayStr));
  const todayTotal = todaySales.reduce((sum, s) => sum + s.total, 0);

  // Shift cash movements summary for the header widget
  const shiftSales = sales.filter((s) => s.date >= cashShift.openedAt);
  const shiftCashSales = shiftSales
    .filter((s) => s.paymentMethod === 'efectivo')
    .reduce((sum, s) => sum + s.total, 0);
  const totalEntradas = cashShift.movements
    .filter((m) => m.type === 'entrada')
    .reduce((sum, m) => sum + m.amount, 0);
  const totalSalidas = cashShift.movements
    .filter((m) => m.type === 'salida')
    .reduce((sum, m) => sum + m.amount, 0);
  const expectedCashInDrawer =
    cashShift.initialCash + shiftCashSales + totalEntradas - totalSalidas;

  const openCashWidget = () => {
    setMovError('');
    setMovSuccessMsg('');
    setIsCashWidgetOpen(true);
  };

  const handleCashWidgetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setMovError('');
    setMovSuccessMsg('');

    if (cashShift.status !== 'open') {
      setMovError('Primero abre el turno de caja para registrar movimientos.');
      return;
    }

    const amt = parseFloat(movAmount);
    if (!amt || amt <= 0) {
      setMovError('Ingresa un monto mayor a $0.');
      return;
    }

    const availableCash = Number(Math.max(0, expectedCashInDrawer).toFixed(2));
    if (movType === 'salida' && Number(amt.toFixed(2)) > availableCash) {
      if (settings.soundEnabled) {
        try {
          soundEffects.error();
        } catch {}
      }
      setMovError(
        `No puedes retirar más dinero del que hay en caja ($${availableCash.toLocaleString('es-MX', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        })} disponibles).`
      );
      return;
    }

    const cleanReason = movReason.trim();
    if (!cleanReason) {
      setMovError(
        movType === 'salida'
          ? 'Indica el proveedor o concepto del pago.'
          : 'Indica el motivo del ingreso de dinero.'
      );
      return;
    }

    const ok = addCashMovement(movType, amt, cleanReason);
    if (!ok) {
      setMovError(
        `No puedes retirar más dinero del que hay en caja ($${availableCash.toLocaleString('es-MX', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        })} disponibles).`
      );
      return;
    }
    if (settings.soundEnabled) {
      soundEffects.cashSuccess();
    }
    setMovAmount('');
    setMovReason('');
    setMovSuccessMsg(
      movType === 'salida'
        ? `Salida registrada: -$${amt.toLocaleString('es-MX', { minimumFractionDigits: 2 })} (${cleanReason})`
        : `Entrada registrada: +$${amt.toLocaleString('es-MX', { minimumFractionDigits: 2 })} (${cleanReason})`
    );
  };

  return (
    <header
      id="main-pos-header"
      style={{
        backgroundColor: 'var(--header-bg-color, #0f172a)',
        borderBottomColor: 'var(--header-border-color, rgba(255, 255, 255, 0.12))'
      }}
      className="text-white border-b shadow-md sticky top-0 z-30 transition-colors duration-200"
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6">
        <div className="flex items-center justify-between h-16 gap-2">
          {/* Logo & Store Info */}
          <div className="flex items-center gap-2.5 min-w-0 shrink">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-400 flex items-center justify-center shadow-lg shadow-emerald-950/40 text-white shrink-0">
              <Store className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h1 className="font-bold text-sm sm:text-base lg:text-lg leading-tight tracking-tight text-white truncate max-w-[140px] sm:max-w-[220px] lg:max-w-none">
                  {settings.storeName}
                </h1>
                <span className="hidden xl:inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                  {cashShift.status === 'open' ? 'Caja Abierta' : 'Caja Cerrada'}
                </span>
              </div>
              <p className="text-xs text-slate-400 hidden xl:block truncate">
                {settings.storeSlogan}
              </p>
            </div>
          </div>

          {/* Quick Metrics, Clock & Cash In/Out Widget */}
          <div className="hidden md:flex items-center gap-2 lg:gap-2.5 text-xs shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              title="Ver resumen de ventas"
              style={{
                backgroundColor: 'var(--header-surface-color, rgba(255, 255, 255, 0.08))',
                borderColor: 'var(--header-surface-border-color, rgba(255, 255, 255, 0.15))'
              }}
              className="hover:bg-white/15 border px-2.5 lg:px-3 py-1.5 rounded-lg flex items-center gap-1.5 lg:gap-2 cursor-pointer transition-all text-left group"
            >
              <CircleDollarSign className="w-4 h-4 text-emerald-400 group-hover:scale-110 transition-transform" />
              <div>
                <span className="text-slate-300 block text-[10px] flex items-center gap-1">
                  <span>Ventas de Hoy</span>
                  <BarChart3 className="w-2.5 h-2.5 text-emerald-400 opacity-60" />
                </span>
                <span className="font-bold text-emerald-400 font-mono text-xs sm:text-sm">
                  ${todayTotal.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </button>

            <div
              style={{
                backgroundColor: 'var(--header-surface-color, rgba(255, 255, 255, 0.08))',
                borderColor: 'var(--header-surface-border-color, rgba(255, 255, 255, 0.15))'
              }}
              className="border px-2.5 lg:px-3 py-1.5 rounded-lg text-right"
            >
              <span className="text-slate-400 block text-[10px]">Turno</span>
              <span className="font-mono text-slate-200 font-medium text-xs">{currentTime}</span>
            </div>

            <button
              type="button"
              id="header-btn-cash-movement"
              onClick={openCashWidget}
              title="Registrar pago a proveedores (salida) o ingreso de dinero a caja (entrada)"
              style={{
                backgroundColor: 'var(--header-surface-color, rgba(255, 255, 255, 0.08))',
                borderColor: 'var(--header-surface-border-color, rgba(255, 255, 255, 0.15))'
              }}
              className="hover:bg-white/15 border px-2.5 lg:px-3 py-1.5 rounded-lg flex items-center gap-1.5 lg:gap-2 cursor-pointer transition-all text-left group"
            >
              <div className="w-6 h-6 rounded-md bg-amber-500/20 border border-amber-400/30 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <ArrowUpDown className="w-3.5 h-3.5 text-amber-300" />
              </div>
              <div>
                <span className="text-slate-300 block text-[10px] leading-tight">
                  Entrada / Salida
                </span>
                {cashShift.movements.length === 0 ? (
                  <span className="font-semibold text-amber-300 text-xs leading-tight block">
                    Proveedores · Caja
                  </span>
                ) : (
                  <span className="font-mono font-bold text-xs leading-tight flex items-center gap-1.5">
                    {totalEntradas > 0 && (
                      <span className="text-emerald-400">
                        +${totalEntradas.toLocaleString('es-MX', { maximumFractionDigits: 0 })}
                      </span>
                    )}
                    {totalSalidas > 0 && (
                      <span className="text-rose-400">
                        -${totalSalidas.toLocaleString('es-MX', { maximumFractionDigits: 0 })}
                      </span>
                    )}
                  </span>
                )}
              </div>
            </button>
          </div>

          {/* User Profile, Offline/Sync Badge, Mobile Cash Widget, Sound & Settings */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => syncNow()}
              title={
                !isOnline || syncStatus === 'offline'
                  ? pendingSyncCount > 0
                    ? `Modo sin internet: ${pendingSyncCount} registro(s) guardados localmente en este dispositivo. Se subirán solos al reconectar.`
                    : 'Modo sin internet: trabajando localmente en este dispositivo.'
                  : syncStatus === 'syncing'
                    ? 'Subiendo registros guardados localmente a la nube...'
                    : 'Conectado y respaldado en la nube'
              }
              className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                !isOnline || syncStatus === 'offline'
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/40 hover:bg-amber-500/30'
                  : syncStatus === 'syncing'
                    ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                    : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/30'
              }`}
            >
              {!isOnline || syncStatus === 'offline' ? (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span className="hidden sm:inline">
                    {pendingSyncCount > 0 ? `Local (${pendingSyncCount})` : 'Modo Local'}
                  </span>
                </>
              ) : syncStatus === 'syncing' ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 text-sky-300 animate-spin shrink-0" />
                  <span className="hidden sm:inline">Subiendo...</span>
                </>
              ) : (
                <>
                  <Wifi className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="hidden xl:inline">En línea</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={openCashWidget}
              title="Entrada / Salida de dinero (Proveedores o Caja)"
              style={{
                backgroundColor: 'var(--header-surface-color, rgba(255, 255, 255, 0.08))',
                borderColor: 'var(--header-surface-border-color, rgba(255, 255, 255, 0.15))'
              }}
              className="md:hidden p-1.5 sm:p-2 rounded-lg border text-amber-300 hover:bg-white/15 transition-colors cursor-pointer"
            >
              <ArrowUpDown className="w-4 h-4" />
            </button>
            {currentUser ? (
              <button
                type="button"
                id="header-btn-user-profile"
                onClick={() => {
                  setAuthModalMode('switch');
                  setIsAuthModalOpen(true);
                }}
                title={`Turno activo: ${currentUser.name}. Clic para cambiar de turno o cerrar sesión.`}
                style={{
                  backgroundColor: 'var(--header-surface-color, rgba(255, 255, 255, 0.08))',
                  borderColor: 'var(--header-surface-border-color, rgba(255, 255, 255, 0.15))'
                }}
                className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg hover:bg-white/15 border text-white transition-all cursor-pointer shadow-xs max-w-[130px] sm:max-w-[170px] lg:max-w-[210px]"
              >
                <span className="text-base shrink-0">{currentUser.emoji || '👤'}</span>
                <div className="text-left truncate">
                  <span className="text-xs font-bold leading-tight block truncate">
                    {currentUser.name}
                  </span>
                  <span
                    className={`text-[9px] font-extrabold uppercase px-1 py-0.2 rounded-xs leading-none inline-block ${
                      currentUser.role === 'admin'
                        ? 'bg-purple-900/80 text-purple-200'
                        : 'bg-blue-900/80 text-blue-200'
                    }`}
                  >
                    {currentUser.role === 'admin' ? 'Admin' : 'Mostrador'}
                  </span>
                </div>
              </button>
            ) : (
              <button
                type="button"
                id="header-btn-login-prompt"
                onClick={() => {
                  setAuthModalMode('login');
                  setIsAuthModalOpen(true);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-950/40 transition-all cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Turno</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                updateSettings({ ...settings, soundEnabled: !settings.soundEnabled })
              }
              title={settings.soundEnabled ? 'Sonidos activados' : 'Sonidos silenciados'}
              className="p-1.5 sm:p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/15 transition-colors border border-transparent hover:border-white/20"
            >
              {settings.soundEnabled ? (
                <Volume2 className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400" />
              ) : (
                <VolumeX className="w-4 h-4 sm:w-5 sm:h-5 text-slate-400" />
              )}
            </button>

            <button
              type="button"
              onClick={handleSettingsClick}
              title={settings.kioskMode ? 'Configuración (Bloqueado por PIN en Modo Kiosco)' : 'Configuración de la tienda'}
              className={`p-2 rounded-lg transition-colors border ${
                settings.kioskMode
                  ? 'text-indigo-300 bg-indigo-950/60 border-indigo-700/60 hover:bg-indigo-900/80 hover:text-white'
                  : 'text-slate-300 hover:text-white hover:bg-white/15 border-transparent hover:border-white/20'
              }`}
            >
              {settings.kioskMode ? (
                <Lock className="w-5 h-5 text-indigo-400" />
              ) : (
                <Settings className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          style={{ borderColor: 'var(--header-border-color, rgba(255, 255, 255, 0.12))' }}
          className="flex items-center overflow-x-auto no-scrollbar gap-1 border-t py-1.5"
        >
          <button
            type="button"
            id="tab-btn-caja"
            onClick={() => setActiveTab('pos')}
            className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer shrink-0 ${
              activeTab === 'pos'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-white/15'
            }`}
          >
            <ShoppingCart className="w-4 h-4 shrink-0" />
            <span>Caja / Venta</span>
            {cartTotalCount > 0 && (
              <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-white text-emerald-800">
                {cartTotalCount}
              </span>
            )}
            <kbd className="hidden lg:inline-block ml-1 text-[10px] font-mono opacity-60 bg-black/30 px-1 rounded">
              F1
            </kbd>
          </button>

          {!settings.kioskMode && (
            <>
              <button
                type="button"
                id="tab-btn-dashboard"
                onClick={() => setActiveTab('dashboard')}
                className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                  activeTab === 'dashboard'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-white/15'
                }`}
              >
                <BarChart3 className="w-4 h-4 shrink-0" />
                <span>Dashboard</span>
              </button>

              <button
                type="button"
                id="tab-btn-inventario"
                onClick={() => setActiveTab('inventario')}
                className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                  activeTab === 'inventario'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-white/15'
                }`}
              >
                <Boxes className="w-4 h-4 shrink-0" />
                <span>Inventario</span>
                <kbd className="hidden lg:inline-block ml-1 text-[10px] font-mono opacity-60 bg-black/30 px-1 rounded">
                  F3
                </kbd>
              </button>

              <button
                type="button"
                id="tab-btn-fiados"
                onClick={() => setActiveTab('fiados')}
                className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                  activeTab === 'fiados'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-white/15'
                }`}
              >
                <BookUser className="w-4 h-4 shrink-0" />
                <span>Fiados</span>
              </button>
            </>
          )}

          <button
            type="button"
            id="tab-btn-corte"
            onClick={() => setActiveTab('corte')}
            className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer shrink-0 ${
              activeTab === 'corte'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-white/15'
            }`}
          >
            <Calculator className="w-4 h-4 shrink-0" />
            <span>Corte de Caja</span>
          </button>

          {!settings.kioskMode && (
            <button
              type="button"
              id="tab-btn-historial"
              onClick={() => setActiveTab('historial')}
              className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                activeTab === 'historial'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-white/15'
              }`}
            >
              <ReceiptText className="w-4 h-4 shrink-0" />
              <span>Historial</span>
            </button>
          )}

          {/* Kiosk Mode badge and unlock trigger in navigation */}
          {settings.kioskMode && (
            <div className="ml-auto flex items-center gap-2 pl-2">
              <span
                id="header-kiosk-badge"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-indigo-950 text-indigo-300 border border-indigo-700/60 shadow-xs whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5 text-indigo-400" />
                <span className="hidden md:inline">Modo Kiosco:</span> Cobro Rápido
              </span>
              <button
                type="button"
                id="header-exit-kiosk-btn"
                onClick={() => {
                  setPinInput('');
                  setPinError('');
                  setIsUnlockModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-amber-300 hover:text-amber-200 border border-slate-600 transition-colors cursor-pointer whitespace-nowrap"
                title="Desbloquear o salir del Modo Kiosco"
              >
                <Unlock className="w-3.5 h-3.5 text-amber-400" />
                <span>Salir Kiosco</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Kiosk Mode PIN Unlock Modal */}
      {isUnlockModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-sm w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-indigo-950 text-white p-4 flex items-center justify-between border-b border-indigo-900">
              <div className="flex items-center gap-2">
                <Lock className="w-5 h-5 text-indigo-400" />
                <h3 className="font-extrabold text-sm">Desbloquear Modo Kiosco</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsUnlockModalOpen(false)}
                className="text-indigo-300 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Ingresa el PIN de administración para salir del modo kiosco o abrir los ajustes de la tienda.
              </p>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  PIN de Seguridad:
                </label>
                <div className="relative">
                  <input
                    type={showUnlockPin ? 'text' : 'password'}
                    maxLength={8}
                    autoFocus
                    placeholder="Ingresa el PIN"
                    value={pinInput}
                    onChange={(e) => {
                      setPinInput(e.target.value);
                      if (pinError) setPinError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleVerifyPin('exit');
                      }
                    }}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-center font-mono font-bold tracking-widest text-base text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-hidden"
                  />
                  <button
                    type="button"
                    onClick={() => setShowUnlockPin(!showUnlockPin)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                    title={showUnlockPin ? 'Ocultar PIN' : 'Ver PIN'}
                  >
                    {showUnlockPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {pinError && (
                  <p className="text-xs font-semibold text-rose-500 mt-1.5 flex items-center gap-1">
                    <span>⚠️</span> {pinError}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2">
                <button
                  type="button"
                  id="btn-confirm-exit-kiosk"
                  onClick={() => handleVerifyPin('exit')}
                  className="w-full py-2.5 px-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Unlock className="w-4 h-4" />
                  <span>Salir Kiosco</span>
                </button>
                <button
                  type="button"
                  id="btn-open-settings-with-pin"
                  onClick={() => handleVerifyPin('settings')}
                  className="w-full py-2.5 px-3 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Settings className="w-4 h-4" />
                  <span>Abrir Ajustes</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Cash In / Cash Out (Proveedores & Caja) Modal */}
      {isCashWidgetOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between border-b border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center text-amber-300">
                  <ArrowUpDown className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm sm:text-base leading-tight">
                    Entrada y Salida de Dinero
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Pago a proveedores o ingreso de efectivo en caja
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCashWidgetOpen(false)}
                className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
                title="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {/* Current Drawer Summary */}
              <div className="grid grid-cols-3 gap-2 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 rounded-xl p-3 text-center">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                    Efectivo en Caja
                  </span>
                  <span className="font-mono font-extrabold text-sm text-slate-900 dark:text-white">
                    ${expectedCashInDrawer.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="border-x border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400 block">
                    Entradas Turno
                  </span>
                  <span className="font-mono font-bold text-sm text-emerald-600 dark:text-emerald-400">
                    +${totalEntradas.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-rose-600 dark:text-rose-400 block">
                    Pagos / Salidas
                  </span>
                  <span className="font-mono font-bold text-sm text-rose-600 dark:text-rose-400">
                    -${totalSalidas.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              {cashShift.status !== 'open' ? (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 space-y-3">
                  <p className="text-xs font-semibold">
                    La caja se encuentra cerrada en este momento. Ábrela para registrar pagos a proveedores o ingresos de efectivo.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        startNewShift(500);
                        setMovError('');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Abrir Caja ($500 fondo)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCashWidgetOpen(false);
                        setActiveTab('corte');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                    >
                      Ir a Corte de Caja
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleCashWidgetSubmit} className="space-y-4">
                  {/* Type Selector */}
                  <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                    <button
                      type="button"
                      onClick={() => {
                        setMovType('salida');
                        setMovReason('');
                        setMovError('');
                        setMovSuccessMsg('');
                      }}
                      className={`py-2.5 px-3 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        movType === 'salida'
                          ? 'bg-rose-600 text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <ArrowUpRight className="w-4 h-4 shrink-0" />
                      <span>Salida · Pago Proveedor</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMovType('entrada');
                        setMovReason('');
                        setMovError('');
                        setMovSuccessMsg('');
                      }}
                      className={`py-2.5 px-3 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        movType === 'entrada'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <ArrowDownLeft className="w-4 h-4 shrink-0" />
                      <span>Entrada · Ingreso a Caja</span>
                    </button>
                  </div>

                  {/* Quick Concept Chips */}
                  <div>
                    <span className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                      {movType === 'salida' ? (
                        <>
                          <Truck className="w-3.5 h-3.5 text-rose-500" />
                          <span> Selección rápida de proveedor:</span>
                        </>
                      ) : (
                        <>
                          <Coins className="w-3.5 h-3.5 text-emerald-500" />
                          <span> Selección rápida de ingreso:</span>
                        </>
                      )}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(movType === 'salida' ? SUPPLIER_QUICK_REASONS : CASH_IN_QUICK_REASONS).map(
                        (preset) => {
                          const label = preset.replace('Pago proveedor: ', '');
                          const isSelected = movReason === preset;
                          return (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => {
                                setMovReason(preset);
                                setMovError('');
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                                isSelected
                                  ? movType === 'salida'
                                    ? 'bg-rose-100 dark:bg-rose-950/70 border-rose-400 text-rose-800 dark:text-rose-200'
                                    : 'bg-emerald-100 dark:bg-emerald-950/70 border-emerald-400 text-emerald-800 dark:text-emerald-200'
                                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        }
                      )}
                    </div>
                  </div>

                  {/* Amount & Reason Inputs */}
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                        Monto ($):
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">
                          $
                        </span>
                        <input
                          type="number"
                          min="1"
                          max="25000"
                          step="any"
                          autoFocus
                          value={movAmount}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === '') {
                              setMovAmount('');
                            } else {
                              const num = parseFloat(raw);
                              setMovAmount(isNaN(num) ? '' : String(Math.min(25000, Math.max(0, num))));
                            }
                            if (movError) setMovError('');
                          }}
                          placeholder="0.00"
                          className="w-full pl-7 pr-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-hidden"
                        />
                      </div>
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                        {movType === 'salida' ? 'Proveedor o Concepto:' : 'Motivo del Ingreso:'}
                      </label>
                      <input
                        type="text"
                        value={movReason}
                        onChange={(e) => {
                          setMovReason(e.target.value);
                          if (movError) setMovError('');
                        }}
                        placeholder={
                          movType === 'salida'
                            ? 'Ej. Pago proveedor Coca-Cola'
                            : 'Ej. Cambio para caja'
                        }
                        className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-semibold text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-hidden"
                      />
                    </div>
                  </div>

                  {(() => {
                    const availableCash = Number(Math.max(0, expectedCashInDrawer).toFixed(2));
                    const typedAmt = parseFloat(movAmount) || 0;
                    const exceedsCash =
                      movType === 'salida' && Number(typedAmt.toFixed(2)) > availableCash;
                    const liveErr = exceedsCash
                      ? `No puedes retirar más dinero del disponible en caja ($${availableCash.toLocaleString(
                          'es-MX',
                          { minimumFractionDigits: 2, maximumFractionDigits: 2 }
                        )}).`
                      : movError;

                    return (
                      <>
                        {liveErr && (
                          <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                            {liveErr}
                          </div>
                        )}

                        {movSuccessMsg && !liveErr && (
                          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>{movSuccessMsg}</span>
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={exceedsCash}
                          className={`w-full py-2.5 px-4 rounded-xl font-extrabold text-xs sm:text-sm shadow-md transition-all flex items-center justify-center gap-2 ${
                            exceedsCash
                              ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed shadow-none'
                              : movType === 'salida'
                                ? 'bg-rose-600 hover:bg-rose-700 text-white cursor-pointer'
                                : 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                          }`}
                        >
                          {movType === 'salida' ? (
                            <>
                              <ArrowUpRight className="w-4 h-4" />
                              <span>Registrar Salida / Pago a Proveedor</span>
                            </>
                          ) : (
                            <>
                              <ArrowDownLeft className="w-4 h-4" />
                              <span>Registrar Entrada de Dinero</span>
                            </>
                          )}
                        </button>
                      </>
                    );
                  })()}
                </form>
              )}

              {/* Recent Movements in Current Shift */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Movimientos de este turno ({cashShift.movements.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsCashWidgetOpen(false);
                      setActiveTab('corte');
                    }}
                    className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    Ver Corte de Caja →
                  </button>
                </div>

                {cashShift.movements.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2 text-center">
                    Aún no hay entradas ni pagos a proveedores registrados hoy.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {cashShift.movements.slice(0, 6).map((mov) => (
                      <div
                        key={mov.id}
                        className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 text-xs"
                      >
                        <div className="min-w-0 pr-2">
                          <span className="font-semibold text-slate-800 dark:text-slate-200 block truncate">
                            {mov.reason}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">{mov.time}</span>
                        </div>
                        <span
                          className={`font-mono font-bold shrink-0 ${
                            mov.type === 'entrada'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {mov.type === 'entrada' ? '+' : '-'}$
                          {mov.amount.toLocaleString('es-MX', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2
                          })}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
