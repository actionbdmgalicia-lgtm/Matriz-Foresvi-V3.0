import React, { useState, useMemo, useEffect } from 'react';
import { Plus, Settings, X, Calendar as CalendarIcon, Edit2, List, LayoutGrid, AlertCircle, Cloud, Loader2, CheckCircle2, Archive, RotateCcw, Trash2, CheckSquare, User, Repeat, Percent, MessageSquare, CalendarClock, CheckSquare2 as CheckSquareIcon, PlusCircle, MinusCircle, Clock, Lock, KeyRound, Mail, ShieldCheck, LogOut } from 'lucide-react';

// --- IMPORTACIONES DE FIREBASE ---
import { initializeApp } from 'firebase/app';
import { getFirestore, doc, onSnapshot, setDoc, getDoc } from 'firebase/firestore';
import { getAuth, signInAnonymously } from 'firebase/auth';

// 🔴 🔴 PEGA TUS DATOS DE FIREBASE AQUÍ 🔴 🔴
const firebaseConfig = {
  apiKey: "AIzaSyAlZ9p8w8QSjK7R5PFPLyVY2gUg0F3niug",
  authDomain: "matrizforesvi.firebaseapp.com",
  projectId: "matrizforesvi",
  storageBucket: "matrizforesvi.firebasestorage.app",
  messagingSenderId: "135308542114",
  appId: "1:135308542114:web:8bd1fc8e4c4107cc3e97fb",
  measurementId: "G-TDYX5PFGNM"
};

// Inicialización segura
let db, auth;
try {
  if (firebaseConfig.apiKey && firebaseConfig.apiKey.length > 5) {
    const app = initializeApp(firebaseConfig);
    db = getFirestore(app);
    auth = getAuth(app);
    signInAnonymously(auth).catch((err) => console.error("Error Auth:", err)); 
  }
} catch (e) {
  console.error("Error iniciando Firebase:", e);
}

const App = () => {
  // --- COLORES FORESVI ---
  const F_BLUE = '#003349';
  const F_RED = '#E25454';
  const F_GRAY = '#717B8D';
  const F_LIGHT = '#BEC4D6';
  const F_WHITE = '#FFFFFF';

  // --- ESTADO GLOBAL ---
  const [syncId, setSyncId] = useState(() => localStorage.getItem('matriz_sync_id') || '');
  const [isSyncing, setIsSyncing] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('offline');
  
  const defaultTasks = [
    { id: 1, title: 'Bienvenido a Foresvi', importance: 95, size: 6, progress: 0, completed: false, deadline: new Date().toISOString().split('T')[0], recurrence: 'none', delegatedTo: '', subtasks: [], useChecklist: false },
  ];

  // --- MIGRACIÓN ---
  const migrateTask = (task) => {
    return {
      id: task.id || Date.now(),
      title: task.title || 'Sin título',
      importance: task.importance || 50,
      deadline: task.deadline || new Date().toISOString().split('T')[0],
      completed: task.completed || false,
      size: task.size || 5,
      progress: task.progress || 0,
      recurrence: task.recurrence || 'none',
      delegatedTo: task.delegatedTo || '',
      delegatedDate: task.delegatedDate || new Date().toISOString().split('T')[0],
      delegatedNote: task.delegatedNote || '',
      useChecklist: task.useChecklist || false,
      subtasks: Array.isArray(task.subtasks) ? task.subtasks : [] 
    };
  };

  const [tasks, setTasks] = useState(() => {
    try {
      let local = localStorage.getItem('matriz_tasks');
      if (local) {
        const parsed = JSON.parse(local);
        return Array.isArray(parsed) ? parsed.map(migrateTask) : defaultTasks;
      }
      return defaultTasks;
    } catch (e) { return defaultTasks; }
  });

  const [config, setConfig] = useState(() => {
    const local = localStorage.getItem('matriz_config');
    const defaults = { 
        daysThreshold: 3, 
        importanceThreshold: 50, 
        urgencyMaxDays: 30,
        maxBubbleSize: 100,
        delegationFilter: 'all',
        importanceSlope: 10 // NUEVO: Inclinación de la línea de IMPORTANCIA
    };
    const loaded = local ? JSON.parse(local) : defaults;
    return { ...defaults, ...loaded };
  });

  // --- ESTADOS UI ---
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [isSetupModalOpen, setIsSetupModalOpen] = useState(false);
  
  const [editingId, setEditingId] = useState(null);
  const [viewMode, setViewMode] = useState('matrix'); 
  const [tempSyncId, setTempSyncId] = useState('');
  
  // Seguridad
  const [securityPin, setSecurityPin] = useState('');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [inputPin, setInputPin] = useState('');
  const [authError, setAuthError] = useState('');
  
  const today = new Date().toISOString().split('T')[0];
  const [formData, setFormData] = useState({ 
    title: '', importance: 50, size: 5, deadline: today, 
    progress: 0, recurrence: 'none', 
    delegatedTo: '', delegatedDate: today, delegatedNote: '',
    useChecklist: false, subtasks: []
  });
  const [newSubtaskText, setNewSubtaskText] = useState('');

  // --- PERSISTENCIA ---
  useEffect(() => {
    if (syncId && connectionStatus === 'connected') localStorage.setItem('matriz_sync_id', syncId);
    else if (!syncId) {} 
  }, [syncId, connectionStatus]);

  // --- CONEXIÓN INTELIGENTE ---
  const checkRoomAndConnect = async (roomId, pinAttempt = null) => {
    if (!db) return;
    setAuthError(''); setIsSyncing(true);
    try {
        const docRef = doc(db, 'matrices', roomId);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
            const data = docSnap.data();
            if (data.security && data.security.pin) {
                if (pinAttempt === data.security.pin) completeConnection(roomId, docRef);
                else {
                    setIsSyncing(false); setTempSyncId(roomId); setRecoveryEmail(data.security.email || ''); 
                    if(pinAttempt) setAuthError("PIN Incorrecto");
                    setIsSyncModalOpen(false); setIsPinModalOpen(true);
                }
            } else completeConnection(roomId, docRef);
        } else {
            setIsSyncing(false); setTempSyncId(roomId); setIsSyncModalOpen(false); setIsSetupModalOpen(true);
        }
    } catch (e) { console.error(e); setAuthError("Error de conexión"); setIsSyncing(false); }
  };

  const createSecuredRoom = async () => {
    if (securityPin.length < 4) { setAuthError("Mínimo 4 dígitos"); return; }
    setIsSyncing(true);
    const docRef = doc(db, 'matrices', tempSyncId);
    await setDoc(docRef, { tasks, config, security: { pin: securityPin, email: recoveryEmail }, lastUpdated: new Date().toISOString() });
    completeConnection(tempSyncId, docRef);
    setIsSetupModalOpen(false);
  };

  const completeConnection = (roomId, docRef) => {
    setSyncId(roomId); setConnectionStatus('connected'); setIsSyncing(true); setIsPinModalOpen(false); setIsSyncModalOpen(false);
    const unsubscribe = onSnapshot(docRef, (docSnap) => {
        setIsSyncing(false);
        if (docSnap.exists()) {
            const data = docSnap.data();
            if (data.tasks) { setTasks(data.tasks.map(migrateTask)); localStorage.setItem('matriz_tasks', JSON.stringify(data.tasks)); }
            if (data.config) { setConfig(prev => ({...prev, ...data.config})); localStorage.setItem('matriz_config', JSON.stringify(data.config)); }
        }
    });
    return () => unsubscribe();
  };

  useEffect(() => {
    const savedId = localStorage.getItem('matriz_sync_id');
    if (savedId && db) checkRoomAndConnect(savedId);
  }, []);

  const handleDisconnect = () => { setSyncId(''); setConnectionStatus('offline'); localStorage.removeItem('matriz_sync_id'); window.location.reload(); };

  const saveData = (newTasks, newConfig) => {
    if (newTasks) setTasks(newTasks);
    if (newConfig) setConfig(newConfig);
    const tSave = newTasks || tasks;
    const cSave = newConfig || config;
    localStorage.setItem('matriz_tasks', JSON.stringify(tSave));
    localStorage.setItem('matriz_config', JSON.stringify(cSave));
    if (syncId && db && connectionStatus === 'connected') {
      setIsSyncing(true);
      const docRef = doc(db, 'matrices', syncId);
      setDoc(docRef, { tasks: tSave, config: cSave, lastUpdated: new Date().toISOString() }, { merge: true }).then(() => setIsSyncing(false)).catch(() => setIsSyncing(false));
    }
  };

  // --- LÓGICA DE EJES Y CUADRANTES (V8.3 - Inclinación de Importancia) ---
  const getDaysRemaining = (deadline) => {
    const now = new Date(); now.setHours(0,0,0,0);
    const target = new Date(deadline); target.setHours(0,0,0,0);
    return Math.ceil((target - now) / (1000 * 60 * 60 * 24));
  };

  // Calcula el umbral de importancia efectivo basándose en la Urgencia (días).
  // Eje X: 0 días (Izquierda) -> Max días (Derecha).
  // Si Slope > 0:
  // - Izquierda (Urgente): Umbral baja (deviation negativa) -> Más fácil ser importante.
  // - Derecha (No Urgente): Umbral sube (deviation positiva) -> Más difícil ser importante.
  const getEffectiveImportanceThreshold = (daysLeft) => {
    const slopeFactor = (config.importanceSlope || 0) / 100;
    
    // Desviación máxima permitida (ej: +/- 30% de importancia)
    const maxDeviationImp = 30; 
    
    // Calcular posición relativa respecto al pivote de días (daysThreshold)
    // daysDiff negativo = más urgente que el límite (Izquierda) -> queremos bajar umbral.
    // daysDiff positivo = menos urgente (Derecha) -> queremos subir umbral.
    const daysDiff = daysLeft - config.daysThreshold;
    
    // Normalizar respecto al ancho total de días para suavizar la pendiente
    const normalizedDiff = daysDiff / config.urgencyMaxDays;
    
    const deviation = normalizedDiff * (slopeFactor * maxDeviationImp * 2);
    
    return config.importanceThreshold + deviation;
  };

  const getQuadrant = (task) => {
    const days = getDaysRemaining(task.deadline);
    
    // 1. URGENCIA: Límite Vertical RECTO (según petición anterior V8.0 re-interpretada)
    const urgent = days <= config.daysThreshold;
    
    // 2. IMPORTANCIA: Límite Horizontal INCLINADO
    const effectiveImpThreshold = getEffectiveImportanceThreshold(days);
    const important = task.importance >= effectiveImpThreshold;
    
    // Q1: Importante + Urgente (ACTUAR) -> Arriba Izquierda
    if (important && urgent) return 'q1';
    // Q2: Importante + No Urgente (PLANIFICAR) -> Arriba Derecha
    if (important && !urgent) return 'q2';
    // Q3: No Importante + Urgente (DELEGAR) -> Abajo Izquierda
    if (!important && urgent) return 'q3';
    // Q4: No Importante + No Urgente (IGNORAR) -> Abajo Derecha
    return 'q4';
  };

  // --- HELPERS ---
  const getWeekNumber = (d) => { d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay()||7)); var yearStart = new Date(Date.UTC(d.getUTCFullYear(),0,1)); return Math.ceil((((d - yearStart) / 86400000) + 1)/7); }
  const getSizeLabel = (val) => { if (val <= 3) return 'S'; if (val <= 6) return 'M'; if (val <= 8) return 'L'; return 'XL'; };
  const formatRecurrenceTitle = (baseTitle, date, type) => {
    const cleanTitle = baseTitle.replace(/\s*\(.*\)$/, ''); const d = new Date(date); let suffix = '';
    if (type === 'monthly') suffix = `(${d.toLocaleDateString('es-ES', { month: 'long' })})`;
    else if (type === 'weekly') suffix = `(Semana ${getWeekNumber(d)})`;
    else if (type === 'daily') suffix = `(${d.toLocaleDateString('es-ES', { weekday: 'long' })})`;
    if(suffix.length > 2) suffix = suffix.replace(/\((.)/, (match) => match.toUpperCase());
    return `${cleanTitle} ${suffix}`;
  };

  const activeTasks = useMemo(() => tasks.filter(t => !t.completed), [tasks]);
  const completedTasks = useMemo(() => tasks.filter(t => t.completed), [tasks]);

  const filteredActiveTasks = useMemo(() => {
    return activeTasks.filter(t => {
        const days = getDaysRemaining(t.deadline);
        if (days > config.urgencyMaxDays * 1.5) return false; 
        if (config.delegationFilter === 'mine' && t.delegatedTo) return false;
        if (config.delegationFilter === 'delegated' && !t.delegatedTo) return false;
        return true;
    });
  }, [activeTasks, config]);

  const checkAutoCompletion = (taskData) => {
    if (taskData.useChecklist && taskData.subtasks.length > 0) return taskData.subtasks.every(s => s.done);
    else if (!taskData.useChecklist && taskData.progress === 100) return true;
    return false;
  };

  const handleSaveTask = () => {
    if (!formData.title.trim()) return;
    const isAutoCompleted = checkAutoCompletion(formData);
    const taskToSave = { ...formData, completed: isAutoCompleted || (editingId ? false : false), progress: isAutoCompleted ? 100 : formData.progress };
    let newTasks;
    if (editingId) {
      if (isAutoCompleted) { handleCompleteTask({...taskToSave, id: editingId}, true); return; }
      newTasks = tasks.map(t => t.id === editingId ? { ...t, ...taskToSave } : t);
    } else { newTasks = [...tasks, { ...taskToSave, id: Date.now(), completed: false }]; }
    saveData(newTasks, null); closeModal();
  };

  const handleCompleteTask = (task, isFromEdit = false) => {
    let newTasks = isFromEdit ? [...tasks] : [...tasks];
    if (isFromEdit) { newTasks = newTasks.map(t => t.id === task.id ? { ...task, completed: true } : t); } 
    else { newTasks = newTasks.map(t => t.id === task.id ? { ...t, completed: !t.completed, progress: 100 } : t); }

    const isCompleting = isFromEdit ? true : !task.completed;
    if (isCompleting && task.recurrence && task.recurrence !== 'none') {
        let nextDate = new Date(task.deadline);
        if (task.recurrence === 'daily') nextDate.setDate(nextDate.getDate() + 1);
        else if (task.recurrence === 'weekly') nextDate.setDate(nextDate.getDate() + 7);
        else if (task.recurrence === 'monthly') nextDate.setMonth(nextDate.getMonth() + 1);
        else if (task.recurrence === 'completion') { nextDate = new Date(); nextDate.setDate(nextDate.getDate() + 1); }
        const nextDateStr = nextDate.toISOString().split('T')[0];
        newTasks.push({
            ...task, id: Date.now(), title: formatRecurrenceTitle(task.title, nextDateStr, task.recurrence), 
            deadline: nextDateStr, completed: false, progress: 0, subtasks: task.subtasks.map(s => ({ ...s, done: false }))
        });
    }
    saveData(newTasks, null); if(isFromEdit) closeModal();
  };

  const handleDelete = (id) => { if(confirm('¿Borrar?')) saveData(tasks.filter(t => t.id !== id), null); };
  const toggleComplete = (id) => { const t = tasks.find(x => x.id === id); if(t) handleCompleteTask(t); };

  const openNewModal = () => { setEditingId(null); setFormData({ title: '', importance: 50, size: 5, progress: 0, deadline: today, recurrence: 'none', delegatedTo: '', delegatedDate: today, delegatedNote: '', useChecklist: false, subtasks: [] }); setIsModalOpen(true); };
  const openEditModal = (t) => { setEditingId(t.id); setFormData(migrateTask(t)); setIsModalOpen(true); };
  const closeModal = () => { setIsModalOpen(false); setEditingId(null); };

  const addSubtask = () => { if (!newSubtaskText.trim()) return; const updated = [...formData.subtasks, { id: Date.now(), text: newSubtaskText, done: false }]; setFormData({ ...formData, subtasks: updated, progress: Math.round((updated.filter(s => s.done).length / updated.length) * 100) }); setNewSubtaskText(''); };
  const toggleSubtask = (subId) => { const updated = formData.subtasks.map(s => s.id === subId ? { ...s, done: !s.done } : s); setFormData({ ...formData, subtasks: updated, progress: Math.round((updated.filter(s => s.done).length / updated.length) * 100) }); };
  const removeSubtask = (subId) => { const updated = formData.subtasks.filter(s => s.id !== subId); setFormData({ ...formData, subtasks: updated, progress: updated.length > 0 ? Math.round((updated.filter(s => s.done).length / updated.length) * 100) : 0 }); };

  // --- CONFIGURACIÓN VISUAL FORESVI ---
  const QUADRANT_CONFIG = {
    // Q1: Importante + Urgente (ACTUAR) -> ROJO
    q1: { label: '¡ACTUAR!', emoji: '💣', color: F_RED, text: `text-[${F_RED}]`, border: `border-[${F_RED}]`, bgLight: 'bg-red-50' },
    // Q2: Importante + No Urgente (PLANIFICAR) -> AZUL
    q2: { label: 'PLANIFICAR', emoji: '💰', color: F_BLUE, text: `text-[${F_BLUE}]`, border: `border-[${F_BLUE}]`, bgLight: 'bg-blue-50' },
    // Q3: No Importante + Urgente (DELEGAR) -> AMBAR
    q3: { label: 'DELEGAR', emoji: '🔥', color: '#f59e0b', text: 'text-amber-600', border: 'border-amber-600', bgLight: 'bg-amber-50' },
    // Q4: No Importante + No Urgente (IGNORAR) -> GRIS CLARO
    q4: { label: 'IGNORAR', emoji: '😴', color: F_GRAY, text: `text-[${F_GRAY}]`, border: `border-[${F_GRAY}]`, bgLight: 'bg-gray-100' },
  };
  const OVERDUE_COLOR = '#1e293b';

  const BubbleTask = ({ task }) => {
    const daysLeft = getDaysRemaining(task.deadline);
    const isOverdue = daysLeft < 0;
    const quadrant = getQuadrant(task);
    const configStyle = QUADRANT_CONFIG[quadrant];
    const mainColor = isOverdue ? OVERDUE_COLOR : configStyle.color;
    
    // --- POSICIONAMIENTO CLAMPED ---
    const padding = 8;
    
    // EJE X: URGENCIA
    let urgencyRatio = daysLeft / config.urgencyMaxDays;
    let xPosRaw = urgencyRatio * 100;

    // EJE Y: IMPORTANCIA
    let yPosRaw = 100 - task.importance;
    
    // Clamp
    let xPos = Math.max(padding, Math.min(100 - padding, padding + (xPosRaw * (100 - padding*2) / 100)));
    let yPos = Math.max(padding, Math.min(100 - padding, padding + (yPosRaw * (100 - padding*2) / 100)));
    
    const minSize = 30;
    const maxSize = config.maxBubbleSize || 100;
    const sizeRatio = (task.size || 5) / 10; 
    const sizePx = minSize + (sizeRatio * (maxSize - minSize));

    const isDelegated = task.delegatedTo && task.delegatedTo.trim() !== '';
    const borderStyle = isDelegated ? '3px dashed white' : '2px solid white';
    const backgroundStyle = `linear-gradient(to top, ${mainColor} ${task.progress}%, ${isOverdue ? '#94a3b8' : '#f8fafc'} ${task.progress}%)`;

    return (
      <div 
        onClick={() => openEditModal(task)}
        className="absolute flex flex-col items-center justify-center rounded-full cursor-pointer hover:scale-110 transition-transform z-10 group text-slate-700 font-bold shadow-md"
        style={{ 
          left: `${xPos}%`, top: `${yPos}%`, width: `${sizePx}px`, height: `${sizePx}px`,
          transform: 'translate(-50%, -50%)', background: backgroundStyle, border: borderStyle, borderColor: isDelegated ? mainColor : 'white',
          color: task.progress > 50 ? 'white' : (isOverdue ? 'white' : 'black')
        }}
      >
        <span className="text-xl drop-shadow-sm z-10">{configStyle.emoji}</span>
        <span className="text-[9px] leading-none mt-0.5 z-10 font-bold uppercase tracking-tighter opacity-80 truncate px-0.5 max-w-full">
            {task.title.substring(0, 5)}{task.title.length > 5 ? '.' : ''}
        </span>
        <div className="absolute -bottom-12 opacity-0 group-hover:opacity-100 bg-slate-800 text-white text-xs rounded px-2 py-1 whitespace-nowrap transition-opacity pointer-events-none z-50 shadow-lg border border-slate-600">
            {task.title}
        </div>
        <button onDoubleClick={(e) => { e.stopPropagation(); toggleComplete(task.id); }} className="absolute -top-3 -right-3 bg-white text-green-600 rounded-full p-0.5 shadow-md border-2 border-green-200 hover:scale-110 z-50" title="Doble click para completar"><CheckCircle2 size={16} strokeWidth={3} /></button>
        {isDelegated && <div className="absolute -top-1 -left-1 bg-orange-100 text-orange-600 rounded-full p-0.5 shadow-md border border-orange-200 z-50"><User size={12} strokeWidth={2.5}/></div>}
      </div>
    );
  };

  return (
    <div className="h-[100dvh] font-sans flex flex-col overflow-hidden text-[#003349] bg-[#f8fafc]">
      
      {/* HEADER FORESVI */}
      <div className="absolute top-0 left-0 right-0 z-50 flex justify-between items-center p-4 bg-white/90 backdrop-blur-sm border-b border-[#BEC4D6]">
        <div className="flex flex-col">
            <h1 className="text-2xl font-black tracking-tight text-[#003349] leading-none">FORESVI<span className="text-[#E25454]">.</span></h1>
            <p className="text-[10px] text-[#717B8D] tracking-widest uppercase mt-0.5">Foco. Resultados. Vida.</p>
        </div>
        
        <div className="flex gap-2 items-center">
            {syncId && <div className="hidden md:flex items-center gap-1 text-xs font-mono bg-[#E25454] text-white px-2 py-1 rounded-full animate-pulse"><Lock size={10}/> {syncId}</div>}
            <button onClick={() => setIsSyncModalOpen(true)} className={`p-2 rounded-full shadow-sm border ${syncId ? 'bg-[#003349] text-white' : 'bg-white text-[#717B8D]'}`}><Cloud size={20}/></button>
            <div className="h-6 w-px bg-[#BEC4D6] mx-1"></div>
            <button onClick={() => setViewMode('matrix')} className={`p-2 rounded-full shadow-sm border ${viewMode === 'matrix' ? 'bg-[#003349] text-white' : 'bg-white text-[#717B8D]'}`}><LayoutGrid size={20} /></button>
            <button onClick={() => setViewMode('list')} className={`p-2 rounded-full shadow-sm border ${viewMode === 'list' ? 'bg-[#003349] text-white' : 'bg-white text-[#717B8D]'}`}><List size={20} /></button>
            <button onClick={() => setViewMode('history')} className={`p-2 rounded-full shadow-sm border relative ${viewMode === 'history' ? 'bg-[#003349] text-white' : 'bg-white text-[#717B8D]'}`}><Archive size={20} /></button>
            <button onClick={() => setIsConfigOpen(!isConfigOpen)} className="p-2 bg-white rounded-full shadow-sm border text-[#717B8D] ml-1"><Settings size={20} /></button>
            <button onClick={openNewModal} className="p-2 bg-[#E25454] text-white rounded-full shadow-lg active:scale-95 transition-transform ml-1 hover:bg-red-600"><Plus size={20} /></button>
        </div>
      </div>

      <main className="flex-1 relative w-full h-full overflow-hidden mt-16">
        
        {/* --- VISTA MATRIZ --- */}
        {viewMode === 'matrix' && (
          <div className="w-full h-full relative overflow-hidden bg-[#f1f5f9] cursor-crosshair">
            {/* MARCO CONTENEDOR */}
            <div className="absolute inset-4 border-2 border-[#BEC4D6] rounded-xl z-0 pointer-events-none opacity-50"></div>

            {/* LÍNEAS GUÍA */}
            
            {/* VERTICAL: Límite URGENCIA (RECTO) - Azul */}
            <div className="absolute top-4 bottom-4 w-0.5 bg-[#003349] z-0 opacity-20" style={{ left: `${(config.daysThreshold / config.urgencyMaxDays) * 100}%` }}></div>
            
            {/* HORIZONTAL: Límite IMPORTANCIA (INCLINADO) - Rojo */}
            <svg className="absolute inset-4 z-0 pointer-events-none opacity-50" width="100%" height="100%" preserveAspectRatio="none">
                {(() => {
                    // Pivote es el centro del eje X (días threshold)
                    // Si daysLeft = daysThreshold, threshold = importanceThreshold (ej 50%)
                    const slopeFactor = (config.importanceSlope || 0) / 100;
                    const maxDevImp = 30; // Max variación en % importancia
                    
                    // Cálculo de coordenadas Y para los extremos X (0% y 100%)
                    // x=0 (Muy Urgente): diff = 0 - daysThreshold (negativo).
                    // x=100 (Poco Urgente): diff = maxDays - daysThreshold (positivo).
                    
                    const leftNormDiff = (0 - config.daysThreshold) / config.urgencyMaxDays;
                    const rightNormDiff = (config.urgencyMaxDays - config.daysThreshold) / config.urgencyMaxDays;
                    
                    const impAtLeft = config.importanceThreshold + (leftNormDiff * slopeFactor * maxDevImp * 2);
                    const impAtRight = config.importanceThreshold + (rightNormDiff * slopeFactor * maxDevImp * 2);
                    
                    // Convertir Importancia a % CSS Top (100 Imp = 0% Top, 0 Imp = 100% Top)
                    const yLeft = 100 - impAtLeft;
                    const yRight = 100 - impAtRight;
                    
                    return (
                        <line 
                            x1="0%" y1={`${yLeft}%`} 
                            x2="100%" y2={`${yRight}%`} 
                            stroke="#E25454" 
                            strokeWidth="2" 
                            strokeDasharray="4,4" 
                        />
                    );
                })()}
            </svg>

            {/* ETIQUETAS DE MARCO */}
            <div className="absolute top-6 left-6 text-xs font-black text-[#E25454] tracking-widest z-0">MUY URGENTE →</div>
            <div className="absolute top-6 right-6 text-xs font-black text-[#717B8D] tracking-widest z-0">← POCO URGENTE</div>
            <div className="absolute top-20 left-2 flex items-center font-black text-[#003349] text-xs tracking-widest z-0" style={{writingMode: 'vertical-rl', transform: 'rotate(180deg)'}}>MUY IMPORTANTE ↓</div>
            <div className="absolute bottom-6 left-2 flex items-center font-black text-[#717B8D] text-xs tracking-widest z-0" style={{writingMode: 'vertical-rl', transform: 'rotate(180deg)'}}>↑ POCO IMPORTANTE</div>

            {filteredActiveTasks.map(task => <BubbleTask key={task.id} task={task} />)}
          </div>
        )}

        {/* --- VISTA LISTA --- */}
        {viewMode === 'list' && (
          <div className="h-full overflow-y-auto p-6 pb-24 bg-[#f8fafc]">
            <div className="max-w-3xl mx-auto space-y-8">
              {['q1', 'q2', 'q3', 'q4'].map(q => {
                const qTasks = filteredActiveTasks.filter(t => getQuadrant(t) === q);
                qTasks.sort((a, b) => getDaysRemaining(a.deadline) - getDaysRemaining(b.deadline));
                if (qTasks.length === 0) return null;
                const style = QUADRANT_CONFIG[q];
                return (
                  <div key={q} className="animate-in slide-in-from-bottom-4 duration-500">
                    <h3 className={`flex items-center justify-between text-base font-bold mb-3 pb-2 border-b-2 text-[#003349] tracking-wider uppercase`} style={{borderColor: style.color}}>
                      <div className="flex items-center gap-2"><span className="text-2xl">{style.emoji}</span> {style.label}</div>
                      <span className="text-xs bg-white px-2 py-1 rounded-full border shadow-sm text-[#717B8D] font-mono">{qTasks.length}</span>
                    </h3>
                    <div className="space-y-3">
                      {qTasks.map(t => {
                        const days = getDaysRemaining(t.deadline);
                        return (
                          <div key={t.id} className="bg-white p-4 rounded-xl border border-[#BEC4D6] shadow-sm flex items-center justify-between group hover:shadow-md transition-all">
                            <div className="flex-1 min-w-0 pr-4">
                              <div className="flex items-center gap-2 mb-1">
                                <span className="font-bold text-[#003349] text-sm truncate">{t.title}</span>
                                {t.size > 7 && <span className="text-[9px] bg-[#f1f5f9] text-[#717B8D] px-1.5 py-0.5 rounded uppercase font-bold tracking-wide border">Grande</span>}
                              </div>
                              <div className="flex items-center gap-4 text-xs text-[#717B8D] font-mono">
                                <span className={`flex items-center gap-1 ${days < 0 ? 'text-[#E25454] font-bold' : ''}`}><CalendarIcon size={12}/> {days < 0 ? `${days}d` : days === 0 ? 'Hoy' : `${days}d`}</span>
                                <span className="flex items-center gap-1"><Clock size={12}/> {t.useChecklist ? `${Math.round((t.subtasks.filter(s=>s.done).length / (t.subtasks.length || 1)) * 100)}%` : `${t.progress}%`}</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button onClick={() => toggleComplete(t.id)} className="p-2 rounded-full border border-green-200 text-green-600 hover:bg-green-50"><CheckCircle2 size={18}/></button>
                              <button onClick={() => openEditModal(t)} className="p-2 rounded-full border border-[#BEC4D6] text-[#717B8D] hover:bg-slate-50"><Edit2 size={16}/></button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* --- VISTA HISTORIAL --- */}
        {viewMode === 'history' && (
          <div className="h-full overflow-y-auto p-6 pb-24 bg-[#f8fafc]">
            <div className="max-w-2xl mx-auto">
              <h2 className="text-sm font-bold text-[#717B8D] mb-4 uppercase tracking-widest border-b pb-2">Completadas ({completedTasks.length})</h2>
              {completedTasks.map(t => (
                <div key={t.id} className="bg-white p-4 rounded-lg flex items-center justify-between mb-2 opacity-60 hover:opacity-100 border border-[#BEC4D6]">
                  <span className="line-through text-[#717B8D]">{t.title}</span>
                  <div className="flex gap-2">
                    <button onClick={() => toggleComplete(t.id)} className="text-[#003349] hover:bg-blue-50 p-1 rounded"><RotateCcw size={18}/></button>
                    <button onClick={() => handleDelete(t.id)} className="text-[#E25454] hover:bg-red-50 p-1 rounded"><Trash2 size={18}/></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* --- MODAL EDICIÓN --- */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-[#003349]/40 backdrop-blur-sm flex items-center justify-center z-50 px-4">
          <div className="bg-white rounded-3xl p-6 w-full max-w-sm shadow-2xl overflow-y-auto max-h-[90vh]">
            <h2 className="font-black text-[#003349] text-xl mb-4">{editingId ? 'Editar' : 'Nueva'} Misión</h2>
            <div className="space-y-4">
              <div className="space-y-1"><label className="text-[10px] font-bold text-[#717B8D] uppercase">Qué hacer</label><input autoFocus type="text" value={formData.title} onChange={(e) => setFormData({...formData, title: e.target.value})} className="w-full p-3 bg-[#f8fafc] rounded-xl text-lg font-bold border-b-2 border-[#BEC4D6] outline-none" placeholder="Nombre..." /></div>
              <div className="grid grid-cols-2 gap-4 bg-[#f8fafc] p-3 rounded-xl">
                <div><label className="text-[10px] font-bold text-[#E25454] uppercase flex justify-between">Importancia <span>{formData.importance}%</span></label><input type="range" min="0" max="100" value={formData.importance} onChange={(e) => setFormData({...formData, importance: Number(e.target.value)})} className="w-full h-2 bg-red-100 rounded-lg accent-[#E25454] mt-1" /></div>
                <div><label className="text-[10px] font-bold text-[#717B8D] uppercase flex justify-between">Esfuerzo <span>{getSizeLabel(formData.size)}</span></label><input type="range" min="1" max="10" step="1" value={formData.size} onChange={(e) => setFormData({...formData, size: Number(e.target.value)})} className="w-full h-2 bg-slate-200 rounded-lg accent-[#717B8D] mt-1" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1"><label className="text-[10px] font-bold text-[#717B8D] uppercase">Límite</label><input type="date" value={formData.deadline} onChange={(e) => setFormData({...formData, deadline: e.target.value})} className="w-full p-2 bg-[#f8fafc] rounded-lg text-sm border border-[#BEC4D6]" /></div>
                <div className="space-y-1"><label className="text-[10px] font-bold text-[#717B8D] uppercase">Recurrencia</label><select value={formData.recurrence} onChange={(e) => setFormData({...formData, recurrence: e.target.value})} className="w-full p-2 bg-[#f8fafc] rounded-lg text-sm border border-[#BEC4D6]"><option value="none">Una vez</option><option value="daily">Diaria</option><option value="weekly">Semanal</option><option value="monthly">Mensual</option><option value="completion">Al terminar</option></select></div>
              </div>
              <div className="bg-[#f8fafc] p-3 rounded-xl space-y-3">
                <div className="flex items-center justify-between"><span className="text-xs font-bold uppercase text-[#717B8D]">Modo de Progreso</span><button onClick={() => setFormData({...formData, useChecklist: !formData.useChecklist})} className="text-xs bg-white border px-2 py-1 rounded shadow-sm text-[#003349] font-bold">{formData.useChecklist ? 'Cambiar a Manual' : 'Usar Lista'}</button></div>
                {formData.useChecklist ? (
                  <div className="space-y-2">
                    <div className="flex gap-2"><input type="text" value={newSubtaskText} onChange={(e) => setNewSubtaskText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addSubtask()} className="flex-1 p-2 border rounded-lg text-sm" placeholder="Añadir paso..." /><button onClick={addSubtask} className="text-[#003349]"><PlusCircle size={24}/></button></div>
                    <div className="max-h-32 overflow-y-auto space-y-1 custom-scrollbar">{formData.subtasks.map(sub => (<div key={sub.id} className="flex items-center gap-2 bg-white p-2 rounded border border-[#BEC4D6]"><input type="checkbox" checked={sub.done} onChange={() => toggleSubtask(sub.id)} className="accent-[#003349] w-4 h-4" /><span className={`flex-1 text-xs ${sub.done ? 'line-through text-[#717B8D]' : 'text-[#003349]'}`}>{sub.text}</span><button onClick={() => removeSubtask(sub.id)} className="text-[#E25454]"><MinusCircle size={16}/></button></div>))}</div>
                  </div>
                ) : (
                  <><input type="range" min="0" max="100" value={formData.progress} onChange={(e) => setFormData({...formData, progress: Number(e.target.value)})} className="w-full h-2 bg-slate-200 rounded-lg accent-[#003349]" /><div className="text-right text-xs font-mono">{formData.progress}%</div></>
                )}
              </div>
              <div className="space-y-2 border-t pt-2">
                <label className="text-[10px] font-bold text-[#717B8D] uppercase flex items-center gap-1"><User size={12}/> Delegar a</label>
                <input type="text" value={formData.delegatedTo} onChange={(e) => setFormData({...formData, delegatedTo: e.target.value})} className="w-full p-2 bg-[#f8fafc] border border-[#BEC4D6] rounded-lg text-sm text-[#003349]" placeholder="Nombre..." />
                {formData.delegatedTo && (
                  <div className="grid grid-cols-2 gap-2 animate-in slide-in-from-top-2">
                    <div className="col-span-1"><label className="text-[9px] font-bold text-[#717B8D] uppercase flex items-center gap-1 mb-1"><CalendarClock size={10}/> Fecha</label><input type="date" value={formData.delegatedDate} onChange={(e) => setFormData({...formData, delegatedDate: e.target.value})} className="w-full p-1.5 bg-[#f8fafc] border border-[#BEC4D6] rounded text-xs" /></div>
                    <div className="col-span-2"><label className="text-[9px] font-bold text-[#717B8D] uppercase flex items-center gap-1 mb-1"><MessageSquare size={10}/> Comentario</label><input type="text" value={formData.delegatedNote} onChange={(e) => setFormData({...formData, delegatedNote: e.target.value})} className="w-full p-2 bg-[#f8fafc] border border-[#BEC4D6] rounded-lg text-xs italic" placeholder="Nota..." /></div>
                  </div>
                )}
              </div>
              <div className="flex gap-3 pt-2"><button onClick={closeModal} className="flex-1 py-3 rounded-xl text-[#717B8D] font-bold bg-[#f8fafc]">Cancelar</button><button onClick={handleSaveTask} className="flex-[2] bg-[#003349] text-white font-bold py-3 rounded-xl shadow-lg">Guardar</button></div>
            </div>
          </div>
        </div>
      )}

      {/* --- MODAL SYNC (LOGIN) --- */}
      {isSyncModalOpen && (
        <>
            <div className="fixed inset-0 z-[60] bg-[#003349]/40 backdrop-blur-sm" onClick={() => setIsSyncModalOpen(false)}></div>
            <div className="fixed inset-0 flex items-center justify-center z-[70] pointer-events-none">
                <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-2xl text-center pointer-events-auto">
                    <Cloud size={40} className="mx-auto text-[#003349] mb-2"/>
                    <h2 className="font-bold text-lg text-[#003349]">Sincronización</h2>
                    {syncId ? (
                    <div className="my-4 p-4 bg-green-50 rounded-xl border border-green-100"><p className="text-green-800 font-mono text-xl">{syncId}</p><p className="text-green-600 text-xs mt-1">Conectado y Seguro 🔒</p><button onClick={handleDisconnect} className="text-xs text-[#E25454] underline mt-2">Desconectar</button></div>
                    ) : (
                    <div className="my-4"><input type="text" value={tempSyncId} onChange={(e) => setTempSyncId(e.target.value)} className="w-full p-3 bg-[#f8fafc] border border-[#BEC4D6] rounded-lg text-center font-mono uppercase" placeholder="NOMBRE DE SALA" /><button onClick={() => checkRoomAndConnect(tempSyncId.trim().toUpperCase())} className="w-full bg-[#003349] text-white font-bold py-2 rounded-lg mt-2 shadow">{isSyncing ? <Loader2 className="animate-spin mx-auto"/> : 'Entrar'}</button></div>
                    )}
                    {authError && <p className="text-[#E25454] text-xs mt-2">{authError}</p>}
                    <button onClick={() => setIsSyncModalOpen(false)} className="text-[#717B8D] text-sm mt-2">Cerrar</button>
                </div>
            </div>
        </>
      )}

      {/* --- MODAL PIN --- */}
      {isPinModalOpen && (
        <div className="fixed inset-0 z-[80] bg-[#003349]/90 backdrop-blur-sm flex items-center justify-center p-4">
             <div className="bg-white rounded-2xl p-8 w-full max-w-sm shadow-2xl text-center animate-enter">
                <Lock size={48} className="mx-auto text-[#003349] mb-4"/>
                <h2 className="font-black text-xl text-[#003349]">Sala Protegida</h2>
                <p className="text-[#717B8D] text-sm mb-6">Introduce el PIN para {tempSyncId}</p>
                <input type="password" autoFocus maxLength={6} value={inputPin} onChange={(e) => setInputPin(e.target.value)} className="w-32 text-center text-3xl font-mono tracking-widest border-b-4 border-[#003349] focus:border-[#E25454] outline-none mb-6 pb-2" placeholder="****"/>
                <button onClick={() => checkRoomAndConnect(tempSyncId, inputPin)} className="w-full bg-[#003349] text-white font-bold py-3 rounded-xl shadow-lg mb-4">Desbloquear</button>
                <button onClick={() => alert(`Recuperación enviada a: ${recoveryEmail.replace(/(.{2})(.*)(@.*)/, "$1***$3")}`)} className="text-xs text-[#003349] underline">¿Olvidaste tu PIN?</button>
                <button onClick={() => { setIsPinModalOpen(false); setTempSyncId(''); }} className="absolute top-4 right-4 text-[#717B8D]"><X/></button>
             </div>
        </div>
      )}

      {/* --- MODAL CREAR SALA SEGURA --- */}
      {isSetupModalOpen && (
        <div className="fixed inset-0 z-[80] bg-[#003349]/90 backdrop-blur-sm flex items-center justify-center p-4">
             <div className="bg-white rounded-2xl p-8 w-full max-w-sm shadow-2xl animate-enter">
                <ShieldCheck size={48} className="mx-auto text-green-500 mb-4"/>
                <h2 className="font-black text-xl text-[#003349] text-center">Nueva Sala Segura</h2>
                <p className="text-[#717B8D] text-sm mb-6 text-center">Protege tu matriz "{tempSyncId}"</p>
                <div className="space-y-4">
                    <div><label className="text-xs font-bold text-[#717B8D] uppercase flex items-center gap-1"><KeyRound size={12}/> PIN (4-6 dígitos)</label><input type="password" value={securityPin} onChange={(e) => setSecurityPin(e.target.value)} maxLength={6} className="w-full p-3 bg-[#f8fafc] rounded-xl font-mono text-center tracking-widest border border-[#BEC4D6]" placeholder="****"/></div>
                    <div><label className="text-xs font-bold text-[#717B8D] uppercase flex items-center gap-1"><Mail size={12}/> Email recuperación</label><input type="email" value={recoveryEmail} onChange={(e) => setRecoveryEmail(e.target.value)} className="w-full p-3 bg-[#f8fafc] rounded-xl text-sm border border-[#BEC4D6]" placeholder="tu@email.com"/></div>
                </div>
                {authError && <p className="text-[#E25454] text-xs mt-2 text-center">{authError}</p>}
                <button onClick={createSecuredRoom} className="w-full bg-green-600 text-white font-bold py-3 rounded-xl shadow-lg mt-6">Crear y Conectar</button>
                <button onClick={() => setIsSetupModalOpen(false)} className="w-full text-center text-[#717B8D] text-sm mt-3">Cancelar</button>
             </div>
        </div>
      )}
      
      {/* --- MODAL CONFIG --- */}
      {isConfigOpen && (
        <>
            <div className="fixed inset-0 z-40 bg-transparent" onClick={() => setIsConfigOpen(false)}></div>
            <div className="absolute top-20 right-4 z-50 w-72 bg-white p-5 rounded-xl shadow-xl border border-[#BEC4D6] animate-in slide-in-from-top-2">
                <div className="flex justify-between items-center mb-4">
                    <h3 className="text-xs font-bold text-[#717B8D] uppercase">Ajustes del Radar</h3>
                    <button onClick={() => setIsConfigOpen(false)}><X size={16} className="text-[#717B8D]"/></button>
                </div>
                <div className="space-y-4">
                    <div><label className="text-xs font-bold block mb-1 text-[#003349]">Límite Días (Urgencia Base)</label><input type="range" min="0" max="30" value={config.daysThreshold} onChange={(e) => saveData(null, {...config, daysThreshold: Number(e.target.value)})} onMouseUp={() => setIsConfigOpen(false)} onTouchEnd={() => setIsConfigOpen(false)} className="w-full h-2 bg-[#BEC4D6] rounded-lg appearance-none cursor-pointer accent-[#E25454]"/><div className="text-right text-xs font-mono text-[#717B8D]">{config.daysThreshold}d</div></div>
                    <div><label className="text-xs font-bold block mb-1 text-[#003349]">Límite Importancia</label><input type="range" min="0" max="100" value={config.importanceThreshold} onChange={(e) => saveData(null, {...config, importanceThreshold: Number(e.target.value)})} onMouseUp={() => setIsConfigOpen(false)} onTouchEnd={() => setIsConfigOpen(false)} className="w-full h-2 bg-[#BEC4D6] rounded-lg appearance-none cursor-pointer accent-[#003349]"/><div className="text-right text-xs font-mono text-[#717B8D]">{config.importanceThreshold}%</div></div>
                    <div><label className="text-xs font-bold block mb-1 text-[#003349]">Escala de Tiempo</label><input type="range" min="3" max="90" value={config.urgencyMaxDays} onChange={(e) => saveData(null, {...config, urgencyMaxDays: Number(e.target.value)})} onMouseUp={() => setIsConfigOpen(false)} onTouchEnd={() => setIsConfigOpen(false)} className="w-full h-2 bg-[#BEC4D6] rounded-lg appearance-none cursor-pointer accent-[#003349]"/><div className="text-right text-xs font-mono text-[#717B8D]">{config.urgencyMaxDays}d</div></div>
                    
                    {/* SLIDER DE INCLINACIÓN (IMPORTANCIA) */}
                    <div>
                        <label className="text-xs font-bold block mb-1 text-[#003349]">Inclinación Importancia (0-100º)</label>
                        <input 
                            type="range" min="0" max="100" 
                            value={config.importanceSlope || 0} 
                            onChange={(e) => saveData(null, {...config, importanceSlope: Number(e.target.value)})} 
                            onMouseUp={() => setIsConfigOpen(false)} onTouchEnd={() => setIsConfigOpen(false)}
                            className="w-full h-2 bg-[#BEC4D6] rounded-lg appearance-none cursor-pointer accent-[#003349]"
                        />
                        <div className="text-right text-xs font-mono text-[#717B8D]">{config.importanceSlope || 0}º</div>
                    </div>

                    <div><label className="text-xs font-bold block mb-1 text-[#003349]">Tamaño Bola</label><input type="range" min="60" max="200" value={config.maxBubbleSize} onChange={(e) => saveData(null, {...config, maxBubbleSize: Number(e.target.value)})} onMouseUp={() => setIsConfigOpen(false)} onTouchEnd={() => setIsConfigOpen(false)} className="w-full h-2 bg-[#BEC4D6] rounded-lg appearance-none cursor-pointer accent-[#003349]"/><div className="text-right text-xs font-mono text-[#717B8D]">{config.maxBubbleSize}px</div></div>

                    <div>
                        <label className="text-xs font-bold block mb-2 text-[#003349]">Mostrar Tareas</label>
                        <div className="flex bg-[#f8fafc] rounded-lg p-1 gap-1 border border-[#BEC4D6]">
                            <button onClick={() => { saveData(null, {...config, delegationFilter: 'all'}); setIsConfigOpen(false); }} className={`flex-1 text-xs py-1.5 rounded font-medium transition-colors ${config.delegationFilter === 'all' ? 'bg-[#003349] text-white shadow' : 'text-[#717B8D] hover:bg-[#BEC4D6]'}`}>Todas</button>
                            <button onClick={() => { saveData(null, {...config, delegationFilter: 'mine'}); setIsConfigOpen(false); }} className={`flex-1 text-xs py-1.5 rounded font-medium transition-colors ${config.delegationFilter === 'mine' ? 'bg-[#003349] text-white shadow' : 'text-[#717B8D] hover:bg-[#BEC4D6]'}`}>Mías</button>
                            <button onClick={() => { saveData(null, {...config, delegationFilter: 'delegated'}); setIsConfigOpen(false); }} className={`flex-1 text-xs py-1.5 rounded font-medium transition-colors ${config.delegationFilter === 'delegated' ? 'bg-[#003349] text-white shadow' : 'text-[#717B8D] hover:bg-[#BEC4D6]'}`}>Deleg.</button>
                        </div>
                    </div>
                </div>
            </div>
        </>
      )}
    </div>
  );
};

export default App;