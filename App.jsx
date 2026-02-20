import React, { useState, useEffect, useMemo } from 'react';
import { 
  LayoutDashboard, CreditCard, ListOrdered, Plus, Trash2, 
  CheckCircle, Circle, Edit3, X, TrendingDown, AlertCircle, 
  Leaf, ChevronLeft, ChevronRight, ArrowUpCircle, ArrowDownCircle, 
  Calendar, Mic, Loader2, Bot
} from 'lucide-react';

// --- FIREBASE IMPORTS ---
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithCustomToken, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, onSnapshot, addDoc, deleteDoc, doc, updateDoc, setDoc, writeBatch } from 'firebase/firestore';

// --- FIREBASE SETUP ---
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : null;
const app = firebaseConfig ? initializeApp(firebaseConfig) : null;
const auth = app ? getAuth(app) : null;
const db = app ? getFirestore(app) : null;
const appId = typeof __app_id !== 'undefined' ? __app_id : 'zenfinance-app';

// --- DADOS INICIAIS DE SEED (Caso o banco de dados esteja vazio) ---
const initialAccounts = [
  { name: 'Inter Cíntia', type: 'Cartão', limit: 300, color: 'bg-orange-500' },
  { name: 'Inter Tiago', type: 'Cartão', limit: 1200, color: 'bg-orange-600' },
  { name: 'Nubank', type: 'Cartão', limit: 100, color: 'bg-purple-600' },
  { name: 'Caixa', type: 'Conta', limit: 250, color: 'bg-blue-600' },
];

const quotes = [
  "Sua reação é uma escolha. Escolha a paz financeira.",
  "Domine a arte do desapego. O que foi gasto, foi gasto. Foque no agora.",
  "Autoproteção emocional inclui saber dizer 'não' para gastos desnecessários.",
  "Viver autenticamente traz liberdade emocional e financeira."
];

export default function App() {
  // --- ESTADOS CORE ---
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [accounts, setAccounts] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  
  // --- ESTADOS DA UI & MODAL ---
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState(null); 
  const [editingItem, setEditingItem] = useState(null); 
  const [currentMonth, setCurrentMonth] = useState('2026-04');
  const [formData, setFormData] = useState({ type: 'expense' });
  const [quoteIndex] = useState(Math.floor(Math.random() * quotes.length));

  // --- ESTADOS DE VOZ (GEMINI) ---
  const [isListening, setIsListening] = useState(false);
  const [isProcessingVoice, setIsProcessingVoice] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState("");

  // --- EFEITO 1: AUTENTICAÇÃO FIREBASE ---
  useEffect(() => {
    if (!auth) {
      setIsLoading(false);
      return;
    }
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (error) {
        console.error("Erro na autenticação:", error);
      }
    };
    initAuth();
    
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (!currentUser) setIsLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // --- EFEITO 2: BUSCAR DADOS DO FIRESTORE ---
  useEffect(() => {
    if (!user || !db) return;

    const accountsRef = collection(db, 'artifacts', appId, 'users', user.uid, 'accounts');
    const txsRef = collection(db, 'artifacts', appId, 'users', user.uid, 'transactions');

    const unsubAccounts = onSnapshot(accountsRef, (snapshot) => {
      const accs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      
      // Seed inicial se estiver vazio
      if (accs.length === 0) {
        initialAccounts.forEach(acc => addDoc(accountsRef, acc));
      } else {
        setAccounts(accs);
      }
    }, (err) => console.error(err));

    const unsubTxs = onSnapshot(txsRef, (snapshot) => {
      setTransactions(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      setIsLoading(false);
    }, (err) => console.error(err));

    return () => {
      unsubAccounts();
      unsubTxs();
    };
  }, [user]);


  // --- FUNÇÕES DE VOZ (INTEGRAÇÃO GEMINI) ---
  const handleVoiceInput = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Seu navegador não suporta reconhecimento de voz nativo. Tente usar o Google Chrome no celular.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'pt-BR';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setIsListening(true);
      setVoiceFeedback("Ouvindo... Diga o valor, descrição e conta.");
    };

    recognition.onresult = async (event) => {
      const transcript = event.results[0][0].transcript;
      setIsListening(false);
      setVoiceFeedback(`Processando: "${transcript}"`);
      await processGeminiVoiceCommand(transcript);
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      setVoiceFeedback("");
      alert("Erro ao capturar voz: " + event.error);
    };

    recognition.start();
  };

  const processGeminiVoiceCommand = async (transcript) => {
    setIsProcessingVoice(true);
    try {
      const apiKey = ""; // Chave injetada no Canvas pelo ambiente
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`;

      const today = new Date().toISOString().split('T')[0];
      const accountNames = accounts.map(a => a.name).join(", ");
      
      const systemPrompt = `Você é o ZenFinance, um assistente financeiro inteligente.
Sua tarefa é extrair dados de uma transação financeira a partir do texto do usuário.
Data de hoje: ${today}
Contas disponíveis cadastradas: ${accountNames}

REGRAS OBRIGATÓRIAS:
- Identifique o valor numérico (amount).
- Identifique a descrição (description).
- Tente adivinhar a conta (account) baseada nas contas disponíveis. Se não souber, use "Dinheiro" ou a primeira disponível.
- Identifique se é despesa (expense) ou rendimento/ganho (income).
- Assuma data de hoje (date: ${today}) se não houver data dita.
- Assuma paid: true para rendimentos, ou paid: false para despesas, a menos que o usuário diga "já paguei".

Retorne APENAS um objeto JSON estrito (sem formatação markdown) com as chaves: description (string), amount (number), account (string), type ("income" ou "expense"), date (string YYYY-MM-DD), paid (boolean).`;

      const payload = {
        contents: [{ parts: [{ text: transcript }] }],
        systemInstruction: { parts: [{ text: systemPrompt }] },
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              description: { type: "STRING" },
              amount: { type: "NUMBER" },
              account: { type: "STRING" },
              type: { type: "STRING" },
              date: { type: "STRING" },
              paid: { type: "BOOLEAN" }
            },
            required: ["description", "amount", "account", "type", "date", "paid"]
          }
        }
      };

      const res = await fetch(url, { method: "POST", body: JSON.stringify(payload) });
      const data = await res.json();
      const resultData = JSON.parse(data.candidates[0].content.parts[0].text);

      // Salva no Firestore
      if (user && db) {
        const txsRef = collection(db, 'artifacts', appId, 'users', user.uid, 'transactions');
        await addDoc(txsRef, resultData);
      }
      
      setVoiceFeedback("Transação adicionada com sucesso!");
      setTimeout(() => setVoiceFeedback(""), 3000);
      
    } catch (error) {
      console.error("Erro no Gemini:", error);
      setVoiceFeedback("Erro ao processar o comando. Tente novamente.");
      setTimeout(() => setVoiceFeedback(""), 3000);
    } finally {
      setIsProcessingVoice(false);
    }
  };


  // --- CÁLCULOS DERIVADOS ---
  const monthlyTransactions = transactions.filter(t => t.date.startsWith(currentMonth));
  const q1Transactions = monthlyTransactions.filter(t => parseInt(t.date.split('-')[2]) <= 15);
  const q2Transactions = monthlyTransactions.filter(t => parseInt(t.date.split('-')[2]) > 15);

  const calcTotals = (txs) => {
    const income = txs.filter(t => t.type === 'income').reduce((acc, curr) => acc + curr.amount, 0);
    const expense = txs.filter(t => t.type === 'expense').reduce((acc, curr) => acc + curr.amount, 0);
    return { income, expense, balance: income - expense };
  };

  const statsQ1 = calcTotals(q1Transactions);
  const statsQ2 = calcTotals(q2Transactions);
  const totalBalanceMonth = (statsQ1.income + statsQ2.income) - (statsQ1.expense + statsQ2.expense);
  const totalDespesas = statsQ1.expense + statsQ2.expense;
  const totalPendente = monthlyTransactions.filter(t => !t.paid && t.type === 'expense').reduce((acc, curr) => acc + curr.amount, 0);
  const contasNaoPagas = monthlyTransactions.filter(t => !t.paid && t.type === 'expense').sort((a, b) => new Date(a.date) - new Date(b.date));


  // --- AÇÕES DO USUÁRIO (FIREBASE) ---
  const changeMonth = (offset) => {
    const [year, month] = currentMonth.split('-').map(Number);
    const newDate = new Date(year, month - 1 + offset, 1);
    setCurrentMonth(`${newDate.getFullYear()}-${String(newDate.getMonth() + 1).padStart(2, '0')}`);
  };

  const togglePaid = async (id, currentStatus) => {
    if (!user || !db) return;
    const docRef = doc(db, 'artifacts', appId, 'users', user.uid, 'transactions', id);
    await updateDoc(docRef, { paid: !currentStatus });
  };

  const deleteTransaction = async (id) => {
    if (!user || !db) return;
    const docRef = doc(db, 'artifacts', appId, 'users', user.uid, 'transactions', id);
    await deleteDoc(docRef);
  };

  const openModal = (type, item = null) => {
    setModalType(type);
    setEditingItem(item);
    setFormData(item || (type === 'transaction' ? { type: 'expense', paid: false } : { type: 'Conta' }));
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setFormData({});
    setEditingItem(null);
  };

  const handleFormChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData({ ...formData, [name]: type === 'checkbox' ? checked : value });
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (!user || !db) return;

    if (modalType === 'transaction') {
      const txsRef = collection(db, 'artifacts', appId, 'users', user.uid, 'transactions');
      const [year, month, day] = (formData.date || new Date().toISOString().split('T')[0]).split('-').map(Number);
      
      if (formData.isRecurring && formData.recurringEndDate) {
        // Lote de recorrência usando Batch para performance e segurança
        const batch = writeBatch(db);
        let currentYear = year, currentMonth = month - 1, iteration = 0;
        const [endYear, endMonth, endDay] = formData.recurringEndDate.split('-').map(Number);
        const endDate = new Date(endYear, endMonth - 1, endDay);
        
        while (true) {
           const currentD = new Date(currentYear, currentMonth, day);
           if (currentD > endDate || iteration > 120) break; // Limite de 10 anos p/ segurança
           
           const newDocRef = doc(txsRef); // Gera ID automaticamente
           batch.set(newDocRef, {
             date: `${currentD.getFullYear()}-${String(currentD.getMonth() + 1).padStart(2, '0')}-${String(currentD.getDate()).padStart(2, '0')}`,
             account: formData.account || (accounts[0] ? accounts[0].name : 'Padrão'),
             description: formData.description,
             amount: parseFloat(formData.amount) || 0,
             paid: formData.type === 'income' ? true : (iteration === 0 ? formData.paid : false),
             type: formData.type || 'expense'
           });
           
           currentMonth++;
           if (currentMonth > 11) { currentMonth = 0; currentYear++; }
           iteration++;
        }
        await batch.commit();
      } else {
        // Lançamento Único
        await addDoc(txsRef, {
          date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
          account: formData.account || (accounts[0] ? accounts[0].name : 'Padrão'),
          description: formData.description,
          amount: parseFloat(formData.amount) || 0,
          paid: formData.type === 'income' ? true : (formData.paid || false),
          type: formData.type || 'expense'
        });
      }
    } else if (modalType === 'account') {
      if (editingItem) {
        const docRef = doc(db, 'artifacts', appId, 'users', user.uid, 'accounts', editingItem.id);
        await updateDoc(docRef, { name: formData.name, type: formData.type, limit: parseFloat(formData.limit) });
      } else {
        const accsRef = collection(db, 'artifacts', appId, 'users', user.uid, 'accounts');
        await addDoc(accsRef, {
          name: formData.name || 'Nova Conta',
          type: formData.type || 'Conta',
          limit: parseFloat(formData.limit) || 0,
          color: 'bg-slate-500'
        });
      }
    }
    closeModal();
  };

  // --- RENDERIZADORES ---
  const formatMonthName = (yyyyMM) => {
    const [year, month] = yyyyMM.split('-');
    return new Date(year, month - 1, 1).toLocaleString('pt-PT', { month: 'long', year: 'numeric' });
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-4 text-blue-600">
          <Loader2 className="animate-spin w-12 h-12" />
          <p className="font-medium text-slate-500">Sincronizando seus dados com a nuvem...</p>
        </div>
      </div>
    );
  }

  const renderDashboard = () => (
    <div className="space-y-6 animate-fadeIn">
      <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-4 flex items-center gap-3 text-emerald-800">
        <Leaf className="w-5 h-5 text-emerald-600 flex-shrink-0" />
        <p className="text-sm font-medium italic">"{quotes[quoteIndex]}"</p>
      </div>

      <div className="flex items-center justify-between bg-white p-4 rounded-2xl shadow-sm border border-slate-100">
        <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
          <Calendar size={20} className="text-blue-600" />
          Resumo Mensal
        </h2>
        <div className="flex items-center gap-4">
          <button onClick={() => changeMonth(-1)} className="p-2 hover:bg-slate-100 rounded-full transition"><ChevronLeft size={20} /></button>
          <span className="font-semibold text-slate-800 min-w-[140px] text-center capitalize">{formatMonthName(currentMonth)}</span>
          <button onClick={() => changeMonth(1)} className="p-2 hover:bg-slate-100 rounded-full transition"><ChevronRight size={20} /></button>
        </div>
      </div>

      {/* Resumo de Quinzenas (Idêntico ao anterior mas reativo aos novos dados) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className={`p-6 rounded-2xl shadow-sm border transition-colors ${statsQ1.balance >= 0 ? 'bg-white border-slate-200' : 'bg-red-50/50 border-red-200'}`}>
          <div className="flex justify-between items-center mb-4 border-b border-slate-100 pb-3">
            <h3 className="font-bold text-slate-800">1.ª Quinzena</h3>
            <span className={`text-sm font-bold px-3 py-1 rounded-full ${statsQ1.balance >= 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>Saldo: R$ {statsQ1.balance.toFixed(2)}</span>
          </div>
          <div className="space-y-3">
            <div className="flex justify-between text-sm"><span className="flex items-center gap-2"><ArrowUpCircle size={16} className="text-emerald-500"/> Rendimentos</span><span className="font-semibold text-emerald-600">R$ {statsQ1.income.toFixed(2)}</span></div>
            <div className="flex justify-between text-sm"><span className="flex items-center gap-2"><ArrowDownCircle size={16} className="text-red-500"/> Despesas</span><span className="font-semibold text-red-600">R$ {statsQ1.expense.toFixed(2)}</span></div>
          </div>
        </div>
        <div className={`p-6 rounded-2xl shadow-sm border transition-colors ${statsQ2.balance >= 0 ? 'bg-white border-slate-200' : 'bg-red-50/50 border-red-200'}`}>
          <div className="flex justify-between items-center mb-4 border-b border-slate-100 pb-3">
            <h3 className="font-bold text-slate-800">2.ª Quinzena</h3>
            <span className={`text-sm font-bold px-3 py-1 rounded-full ${statsQ2.balance >= 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>Saldo: R$ {statsQ2.balance.toFixed(2)}</span>
          </div>
          <div className="space-y-3">
            <div className="flex justify-between text-sm"><span className="flex items-center gap-2"><ArrowUpCircle size={16} className="text-emerald-500"/> Rendimentos</span><span className="font-semibold text-emerald-600">R$ {statsQ2.income.toFixed(2)}</span></div>
            <div className="flex justify-between text-sm"><span className="flex items-center gap-2"><ArrowDownCircle size={16} className="text-red-500"/> Despesas</span><span className="font-semibold text-red-600">R$ {statsQ2.expense.toFixed(2)}</span></div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
          <p className="text-sm font-medium text-slate-500 mb-1">Total de Despesas</p>
          <h3 className="text-2xl font-bold text-slate-800">R$ {totalDespesas.toFixed(2)}</h3>
        </div>
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
          <p className="text-sm font-medium text-slate-500 mb-1">Saldo Final Previsto</p>
          <h3 className={`text-2xl font-bold ${totalBalanceMonth >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>R$ {totalBalanceMonth.toFixed(2)}</h3>
        </div>
        <div className="bg-red-50 p-6 rounded-2xl shadow-sm border-2 border-red-200 relative">
          <div className="absolute top-0 right-0 p-4 opacity-10"><AlertCircle size={64} /></div>
          <p className="text-sm font-bold text-red-600 mb-1">Falta Pagar</p>
          <h3 className="text-3xl font-black text-red-700">R$ {totalPendente.toFixed(2)}</h3>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-100 bg-red-500 text-white flex justify-between items-center">
          <h2 className="text-lg font-bold flex items-center gap-2"><AlertCircle size={20} /> Próximos Vencimentos</h2>
          <button onClick={() => setActiveTab('transactions')} className="text-sm font-medium bg-white text-red-600 px-3 py-1 rounded-full">Ver Todas</button>
        </div>
        <div className="divide-y divide-slate-100">
          {contasNaoPagas.length === 0 ? (
            <div className="p-8 text-center text-slate-500"><p>Nenhuma conta pendente.</p></div>
          ) : (
            contasNaoPagas.slice(0, 5).map(tx => (
              <div key={tx.id} className="p-4 flex justify-between items-center">
                <div className="flex items-center gap-4">
                  <button onClick={() => togglePaid(tx.id, tx.paid)} className="text-slate-300 hover:text-emerald-500"><Circle size={28} /></button>
                  <div>
                    <p className="font-semibold text-slate-800">{tx.description}</p>
                    <p className="text-sm text-slate-500">{tx.account} • {new Date(tx.date).toLocaleDateString('pt-BR')}</p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="font-bold text-red-600 block">R$ {tx.amount.toFixed(2)}</span>
                  <button onClick={() => togglePaid(tx.id, tx.paid)} className="text-xs text-blue-600 mt-1">Dar Baixa</button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );

  const renderTransactions = () => (
    <div className="space-y-6 animate-fadeIn">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h2 className="text-2xl font-bold text-slate-800">Lançamentos</h2>
        <div className="flex items-center gap-4 flex-wrap">
          {/* BOTÃO DO ASSISTENTE DE VOZ GEMINI */}
          <div className="flex items-center gap-2">
            <button 
              onClick={handleVoiceInput}
              disabled={isListening || isProcessingVoice}
              className={`p-3 rounded-full flex items-center justify-center transition-all shadow-sm ${
                isListening ? 'bg-red-500 text-white animate-pulse' : 
                isProcessingVoice ? 'bg-purple-100 text-purple-600' : 'bg-slate-800 text-white hover:bg-slate-700'
              }`}
              title="Adicionar lançamento por voz"
            >
              {isProcessingVoice ? <Loader2 size={18} className="animate-spin" /> : <Mic size={18} />}
            </button>
            {(voiceFeedback) && (
              <span className="text-sm font-medium flex items-center gap-2 text-purple-700 bg-purple-50 px-3 py-1.5 rounded-lg border border-purple-100 animate-fadeIn">
                <Bot size={16} /> {voiceFeedback}
              </span>
            )}
          </div>
          
          <button onClick={() => openModal('transaction')} className="bg-blue-600 text-white px-4 py-2 rounded-xl flex items-center gap-2 hover:bg-blue-700 shadow-sm">
            <Plus size={18} /> Novo Lançamento
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 text-slate-500 text-sm">
              <th className="p-4 border-b">Status</th>
              <th className="p-4 border-b">Data</th>
              <th className="p-4 border-b">Descrição</th>
              <th className="p-4 border-b">Conta</th>
              <th className="p-4 border-b text-right">Valor</th>
              <th className="p-4 border-b text-center">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {monthlyTransactions.sort((a,b) => new Date(b.date) - new Date(a.date)).map((tx) => (
              <tr key={tx.id} className={tx.type === 'income' ? 'bg-emerald-50/30' : tx.paid ? '' : 'bg-red-50/50'}>
                <td className="p-4">
                  {tx.type === 'income' ? (
                    <span className="flex items-center gap-2 px-3 py-1 rounded-full text-sm bg-emerald-100 text-emerald-700 w-fit"><ArrowUpCircle size={16} /> Rendimento</span>
                  ) : (
                    <button onClick={() => togglePaid(tx.id, tx.paid)} className={`flex items-center gap-2 px-3 py-1 rounded-full text-sm w-fit ${tx.paid ? 'bg-slate-100 text-slate-700' : 'bg-red-100 text-red-700'}`}>
                      {tx.paid ? <CheckCircle size={16} /> : <Circle size={16} />} {tx.paid ? 'Pago' : 'Pendente'}
                    </button>
                  )}
                </td>
                <td className="p-4">{new Date(tx.date).toLocaleDateString('pt-PT')}</td>
                <td className="p-4 font-medium">{tx.description}</td>
                <td className="p-4"><span className="px-2 py-1 bg-slate-100 rounded-md text-xs">{tx.account}</span></td>
                <td className={`p-4 text-right font-bold ${tx.type === 'income' ? 'text-emerald-600' : (!tx.paid ? 'text-red-600' : '')}`}>
                  {tx.type === 'income' ? '+' : '-'} R$ {tx.amount.toFixed(2)}
                </td>
                <td className="p-4 text-center">
                  <button onClick={() => deleteTransaction(tx.id)} className="p-2 text-slate-400 hover:text-red-600"><Trash2 size={18} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderAccounts = () => (
    <div className="space-y-6 animate-fadeIn">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold text-slate-800">Contas e Cartões</h2>
        <button onClick={() => openModal('account')} className="bg-slate-800 text-white px-4 py-2 rounded-xl flex items-center gap-2">
          <Plus size={18} /> Nova Conta
        </button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {accounts.map(acc => {
          const spent = monthlyTransactions.filter(t => t.account === acc.name && t.type !== 'income').reduce((sum, t) => sum + t.amount, 0);
          return (
            <div key={acc.id} className="bg-white p-6 rounded-2xl border border-slate-200 flex flex-col gap-4">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="font-bold text-lg">{acc.name}</h3>
                  <p className="text-xs text-slate-500 uppercase">{acc.type}</p>
                </div>
                <button onClick={() => openModal('account', acc)} className="text-slate-400 hover:text-blue-600"><Edit3 size={18} /></button>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl">
                <p className="text-sm text-slate-500">Limite</p>
                <p className="text-xl font-bold">R$ {acc.limit.toFixed(2)}</p>
              </div>
              <div>
                <div className="flex justify-between text-sm mb-1">
                  <span>Utilizado</span><span>R$ {spent.toFixed(2)}</span>
                </div>
                <div className="w-full bg-slate-200 rounded-full h-2">
                  <div className={`h-2 rounded-full ${spent > acc.limit ? 'bg-red-500' : 'bg-blue-500'}`} style={{ width: `${Math.min((spent / (acc.limit || 1)) * 100, 100)}%` }}></div>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 flex flex-col md:flex-row">
      <nav className="w-full md:w-64 bg-white border-r border-slate-200 px-4 py-6 flex flex-col gap-8 md:min-h-screen z-10">
        <div className="flex items-center gap-3 px-2">
          <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center text-white font-bold text-xl">Z</div>
          <div><h1 className="font-black text-xl">ZenFinance</h1><p className="text-xs text-slate-500">Controle Consciente</p></div>
        </div>
        <div className="flex flex-row md:flex-col gap-2 overflow-x-auto pb-4 md:pb-0">
          <button onClick={() => setActiveTab('dashboard')} className={`flex items-center gap-3 px-4 py-3 rounded-xl ${activeTab === 'dashboard' ? 'bg-blue-50 text-blue-700' : 'text-slate-600'}`}><LayoutDashboard size={20} /> Visão Geral</button>
          <button onClick={() => setActiveTab('transactions')} className={`flex items-center gap-3 px-4 py-3 rounded-xl ${activeTab === 'transactions' ? 'bg-blue-50 text-blue-700' : 'text-slate-600'}`}><ListOrdered size={20} /> Lançamentos</button>
          <button onClick={() => setActiveTab('accounts')} className={`flex items-center gap-3 px-4 py-3 rounded-xl ${activeTab === 'accounts' ? 'bg-blue-50 text-blue-700' : 'text-slate-600'}`}><CreditCard size={20} /> Contas</button>
        </div>
      </nav>

      <main className="flex-1 p-6 md:p-10 max-w-6xl mx-auto w-full">
        {activeTab === 'dashboard' && renderDashboard()}
        {activeTab === 'transactions' && renderTransactions()}
        {activeTab === 'accounts' && renderAccounts()}
      </main>

      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md my-auto">
            <div className="flex justify-between items-center p-5 border-b bg-slate-50 rounded-t-2xl">
              <h3 className="font-bold">{modalType === 'transaction' ? 'Adicionar Lançamento' : (editingItem ? 'Editar Conta' : 'Nova Conta')}</h3>
              <button onClick={closeModal}><X size={20} /></button>
            </div>
            
            <form onSubmit={handleFormSubmit} className="p-6 space-y-4">
              {modalType === 'transaction' ? (
                <>
                  <div className="flex gap-4">
                    <label className={`flex-1 flex justify-center gap-2 p-3 rounded-lg border cursor-pointer ${formData.type === 'expense' || !formData.type ? 'bg-red-50 border-red-200 text-red-700' : 'bg-white text-slate-500'}`}><input type="radio" name="type" value="expense" onChange={handleFormChange} className="hidden" /> Despesa</label>
                    <label className={`flex-1 flex justify-center gap-2 p-3 rounded-lg border cursor-pointer ${formData.type === 'income' ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-white text-slate-500'}`}><input type="radio" name="type" value="income" onChange={handleFormChange} className="hidden" /> Rendimento</label>
                  </div>
                  <div><label className="text-sm">Descrição</label><input type="text" name="description" value={formData.description || ''} onChange={handleFormChange} required className="w-full px-4 py-2 border rounded-lg" /></div>
                  <div className="grid grid-cols-2 gap-4">
                    <div><label className="text-sm">Valor (R$)</label><input type="number" step="0.01" name="amount" value={formData.amount || ''} onChange={handleFormChange} required className="w-full px-4 py-2 border rounded-lg" /></div>
                    <div><label className="text-sm">Data</label><input type="date" name="date" value={formData.date || ''} onChange={handleFormChange} required className="w-full px-4 py-2 border rounded-lg" /></div>
                  </div>
                  <div>
                    <label className="text-sm">Conta</label>
                    <select name="account" value={formData.account || ''} onChange={handleFormChange} required className="w-full px-4 py-2 border rounded-lg">
                      <option value="">Selecione...</option>
                      {accounts.map(acc => <option key={acc.id} value={acc.name}>{acc.name}</option>)}
                    </select>
                  </div>
                  {(!formData.type || formData.type === 'expense') && (
                    <label className="flex items-center gap-3 mt-2"><input type="checkbox" name="paid" checked={formData.paid || false} onChange={handleFormChange} className="w-5 h-5" /> Já está paga</label>
                  )}
                  <div className="pt-2 border-t mt-4"><label className="flex items-center gap-3"><input type="checkbox" name="isRecurring" checked={formData.isRecurring || false} onChange={handleFormChange} className="w-5 h-5" /> Repetir mensalmente</label></div>
                  {formData.isRecurring && (
                    <div className="p-4 bg-slate-50 border rounded-lg"><label className="text-sm">Até quando repetir?</label><input type="date" name="recurringEndDate" value={formData.recurringEndDate || ''} onChange={handleFormChange} required className="w-full px-4 py-2 border rounded-lg" /></div>
                  )}
                </>
              ) : (
                <>
                  <div><label className="text-sm">Nome da Conta</label><input type="text" name="name" value={formData.name || ''} onChange={handleFormChange} required className="w-full px-4 py-2 border rounded-lg" /></div>
                  <div className="grid grid-cols-2 gap-4">
                    <div><label className="text-sm">Tipo</label><select name="type" value={formData.type || 'Conta'} onChange={handleFormChange} className="w-full px-4 py-2 border rounded-lg"><option>Cartão</option><option>Conta</option></select></div>
                    <div><label className="text-sm">Limite (R$)</label><input type="number" step="0.01" name="limit" value={formData.limit || ''} onChange={handleFormChange} required className="w-full px-4 py-2 border rounded-lg" /></div>
                  </div>
                </>
              )}
              <div className="pt-4 flex justify-end gap-3"><button type="button" onClick={closeModal} className="px-5 py-2 text-slate-600">Cancelar</button><button type="submit" className="px-5 py-2 bg-blue-600 text-white rounded-lg">Salvar</button></div>
            </form>
          </div>
        </div>
      )}
      <style dangerouslySetInnerHTML={{__html: `@keyframes fadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } } .animate-fadeIn { animation: fadeIn 0.4s ease-out forwards; }`}} />
    </div>
  );
}
