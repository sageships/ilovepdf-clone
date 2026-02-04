'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { PDFDocument } from 'pdf-lib';

interface QpdfModule {
  FS: {
    writeFile(path: string, data: Uint8Array): void;
    readFile(path: string): Uint8Array;
    unlink(path: string): void;
  };
  callMain(args: string[]): number;
}

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState<'idle' | 'processing' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [qpdfReady, setQpdfReady] = useState(false);
  const qpdfRef = useRef<QpdfModule | null>(null);

  useEffect(() => {
    const loadQpdf = async () => {
      try {
        const createModule = (await import('@neslinesli93/qpdf-wasm')).default;
        const qpdf = await createModule({
          locateFile: () => '/qpdf.wasm',
          noInitialRun: true,
        });
        qpdfRef.current = qpdf;
        setQpdfReady(true);
      } catch (err) {
        console.error('Failed to load qpdf-wasm:', err);
      }
    };
    loadQpdf();
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile?.type === 'application/pdf') {
      setFile(droppedFile);
      setStatus('idle');
      setErrorMessage('');
    }
  }, []);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      setFile(selectedFile);
      setStatus('idle');
      setErrorMessage('');
    }
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const unlockWithPdfLib = async (arrayBuffer: ArrayBuffer): Promise<Blob | null> => {
    try {
      const pdfDoc = await PDFDocument.load(arrayBuffer, { ignoreEncryption: true });
      const unlockedPdfBytes = await pdfDoc.save();
      return new Blob([new Uint8Array(unlockedPdfBytes)], { type: 'application/pdf' });
    } catch {
      return null;
    }
  };

  const unlockWithQpdf = async (arrayBuffer: ArrayBuffer, pwd: string): Promise<Blob | null> => {
    const qpdf = qpdfRef.current;
    if (!qpdf) return null;

    try {
      const inputData = new Uint8Array(arrayBuffer);
      qpdf.FS.writeFile('/input.pdf', inputData);

      const args = ['--decrypt'];
      if (pwd) args.push(`--password=${pwd}`);
      args.push('/input.pdf', '/output.pdf');

      const exitCode = qpdf.callMain(args);

      if (exitCode === 0 || exitCode === 3) {
        const outputData = qpdf.FS.readFile('/output.pdf');
        try {
          qpdf.FS.unlink('/input.pdf');
          qpdf.FS.unlink('/output.pdf');
        } catch {}
        return new Blob([new Uint8Array(outputData)], { type: 'application/pdf' });
      }

      try { qpdf.FS.unlink('/input.pdf'); } catch {}
      return null;
    } catch (error) {
      console.error('qpdf error:', error);
      return null;
    }
  };

  const unlockPdf = async () => {
    if (!file) return;

    setStatus('processing');
    setErrorMessage('');
    setStatusText('Analyzing PDF...');

    try {
      const arrayBuffer = await file.arrayBuffer();
      const outputFilename = file.name.replace('.pdf', '_unlocked.pdf');

      setStatusText('Attempting quick unlock...');
      let blob = await unlockWithPdfLib(arrayBuffer);

      if (blob) {
        try {
          const testBuffer = await blob.arrayBuffer();
          await PDFDocument.load(testBuffer);
          downloadBlob(blob, outputFilename);
          setStatus('success');
          return;
        } catch {
          blob = null;
        }
      }

      if (qpdfReady && qpdfRef.current) {
        setStatusText('Decrypting with QPDF...');
        blob = await unlockWithQpdf(arrayBuffer, password);

        if (blob) {
          downloadBlob(blob, outputFilename);
          setStatus('success');
          return;
        }
      }

      setStatus('error');
      if (!password) {
        setErrorMessage('This PDF requires a password. Please enter it below and try again.');
      } else if (!qpdfReady) {
        setErrorMessage('Decryption engine loading. Please wait and retry.');
      } else {
        setErrorMessage('Incorrect password or unsupported encryption.');
      }
    } catch (error) {
      console.error('Unlock failed:', error);
      setStatus('error');
      setErrorMessage('Something went wrong. Please try again.');
    }
  };

  const reset = () => {
    setFile(null);
    setPassword('');
    setStatus('idle');
    setErrorMessage('');
    setStatusText('');
  };

  return (
    <main className="min-h-screen bg-[#0a0a0f] text-white overflow-hidden relative">
      {/* Animated background */}
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute -top-1/2 -left-1/2 w-full h-full bg-gradient-to-br from-violet-600/20 via-transparent to-transparent rounded-full blur-3xl animate-pulse" />
        <div className="absolute -bottom-1/2 -right-1/2 w-full h-full bg-gradient-to-tl from-cyan-600/20 via-transparent to-transparent rounded-full blur-3xl animate-pulse" style={{ animationDelay: '1s' }} />
      </div>

      {/* Grid pattern */}
      <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:64px_64px]" />

      <div className="relative z-10">
        {/* Header */}
        <header className="border-b border-white/5">
          <div className="max-w-5xl mx-auto px-6 py-5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-cyan-500 flex items-center justify-center">
                <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 10.5V6.75a4.5 4.5 0 119 0v3.75M3.75 21.75h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H3.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                </svg>
              </div>
              <span className="text-xl font-semibold tracking-tight">UnlockPDF</span>
            </div>
            {qpdfReady && (
              <div className="flex items-center gap-2 text-xs text-emerald-400 bg-emerald-400/10 px-3 py-1.5 rounded-full">
                <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse" />
                Engine Ready
              </div>
            )}
          </div>
        </header>

        {/* Main Content */}
        <div className="max-w-2xl mx-auto px-6 py-16">
          {/* Hero */}
          <div className="text-center mb-12">
            <h1 className="text-4xl sm:text-5xl font-bold mb-4 bg-gradient-to-r from-white via-white to-white/60 bg-clip-text text-transparent">
              Unlock Your PDFs
            </h1>
            <p className="text-lg text-white/50 max-w-md mx-auto">
              Remove password protection instantly. Your files never leave your browser.
            </p>
          </div>

          {/* Card */}
          <div className="bg-white/[0.03] backdrop-blur-xl border border-white/10 rounded-3xl p-8 shadow-2xl shadow-black/20">
            {status === 'success' ? (
              <div className="text-center py-8">
                <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-gradient-to-br from-emerald-500/20 to-emerald-500/5 flex items-center justify-center ring-1 ring-emerald-500/20">
                  <svg className="w-10 h-10 text-emerald-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                  </svg>
                </div>
                <h3 className="text-2xl font-semibold mb-2">PDF Unlocked!</h3>
                <p className="text-white/50 mb-8">Your file has been downloaded successfully.</p>
                <button
                  onClick={reset}
                  className="px-6 py-3 bg-white/10 hover:bg-white/15 border border-white/10 rounded-xl font-medium transition-all duration-200"
                >
                  Unlock Another PDF
                </button>
              </div>
            ) : !file ? (
              <div
                className={`relative border-2 border-dashed rounded-2xl p-12 text-center transition-all duration-300 ${
                  isDragging
                    ? 'border-violet-500 bg-violet-500/10'
                    : 'border-white/10 hover:border-white/20 hover:bg-white/[0.02]'
                }`}
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
              >
                <div className="w-16 h-16 mx-auto mb-6 rounded-2xl bg-gradient-to-br from-violet-500/20 to-cyan-500/20 flex items-center justify-center ring-1 ring-white/10">
                  <svg className="w-8 h-8 text-white/70" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.233-2.33 3 3 0 013.758 3.848A3.752 3.752 0 0118 19.5H6.75z" />
                  </svg>
                </div>
                <label className="cursor-pointer">
                  <span className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-violet-600 to-cyan-600 hover:from-violet-500 hover:to-cyan-500 rounded-xl font-medium transition-all duration-200 shadow-lg shadow-violet-500/25">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                    </svg>
                    Select PDF
                  </span>
                  <input type="file" accept=".pdf" onChange={handleFileSelect} className="hidden" />
                </label>
                <p className="mt-4 text-sm text-white/30">or drag and drop here</p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* File preview */}
                <div className="flex items-center gap-4 p-4 bg-white/5 rounded-xl border border-white/5">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-rose-500/20 to-orange-500/20 flex items-center justify-center ring-1 ring-white/10">
                    <svg className="w-6 h-6 text-rose-400" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                    </svg>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate">{file.name}</p>
                    <p className="text-sm text-white/40">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                  </div>
                  <button
                    onClick={reset}
                    disabled={status === 'processing'}
                    className="p-2 text-white/30 hover:text-white/60 hover:bg-white/5 rounded-lg transition-colors disabled:opacity-50"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                {/* Password input */}
                <div>
                  <label className="block text-sm font-medium text-white/60 mb-2">
                    Password <span className="text-white/30">(if required)</span>
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter PDF password"
                    disabled={status === 'processing'}
                    className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-violet-500/50 focus:border-violet-500/50 transition-all disabled:opacity-50"
                  />
                </div>

                {/* Status */}
                {status === 'processing' && (
                  <div className="flex items-center justify-center gap-3 py-2 text-white/60">
                    <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    <span>{statusText}</span>
                  </div>
                )}

                {/* Error */}
                {status === 'error' && (
                  <div className="flex items-start gap-3 p-4 bg-rose-500/10 border border-rose-500/20 rounded-xl">
                    <svg className="w-5 h-5 text-rose-400 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
                    </svg>
                    <p className="text-sm text-rose-300">{errorMessage}</p>
                  </div>
                )}

                {/* Unlock button */}
                <button
                  onClick={unlockPdf}
                  disabled={status === 'processing'}
                  className="w-full py-4 bg-gradient-to-r from-violet-600 to-cyan-600 hover:from-violet-500 hover:to-cyan-500 disabled:from-violet-600/50 disabled:to-cyan-600/50 rounded-xl font-semibold transition-all duration-200 shadow-lg shadow-violet-500/25 disabled:shadow-none disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {status === 'processing' ? (
                    'Processing...'
                  ) : (
                    <>
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 10.5V6.75a4.5 4.5 0 119 0v3.75M3.75 21.75h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H3.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                      </svg>
                      Unlock PDF
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Features */}
          <div className="grid sm:grid-cols-3 gap-4 mt-12">
            {[
              { icon: 'M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z', title: 'Secure', desc: '100% client-side processing' },
              { icon: 'M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z', title: 'Fast', desc: 'Powered by QPDF engine' },
              { icon: 'M21 11.25v8.25a1.5 1.5 0 01-1.5 1.5H5.25a1.5 1.5 0 01-1.5-1.5v-8.25M12 4.875A2.625 2.625 0 109.375 7.5H12m0-2.625V7.5m0-2.625A2.625 2.625 0 1114.625 7.5H12m0 0V21m-8.625-9.75h18c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125h-18c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z', title: 'Free', desc: 'No limits, no signup' },
            ].map((f, i) => (
              <div key={i} className="p-5 bg-white/[0.02] border border-white/5 rounded-2xl text-center">
                <div className="w-10 h-10 mx-auto mb-3 rounded-xl bg-white/5 flex items-center justify-center">
                  <svg className="w-5 h-5 text-white/50" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d={f.icon} />
                  </svg>
                </div>
                <h3 className="font-medium mb-1">{f.title}</h3>
                <p className="text-sm text-white/40">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <footer className="border-t border-white/5 mt-16">
          <div className="max-w-5xl mx-auto px-6 py-6 text-center text-sm text-white/30">
            Built by <a href="https://github.com/sageships" className="text-white/50 hover:text-white transition-colors">Sage</a>
          </div>
        </footer>
      </div>
    </main>
  );
}
