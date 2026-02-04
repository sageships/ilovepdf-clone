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

  // Load qpdf-wasm on client side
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
        console.log('qpdf-wasm loaded successfully');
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

  // Method 1: Try pdf-lib (for simple restriction removal)
  const unlockWithPdfLib = async (arrayBuffer: ArrayBuffer): Promise<Blob | null> => {
    try {
      const pdfDoc = await PDFDocument.load(arrayBuffer, {
        ignoreEncryption: true,
      });
      const unlockedPdfBytes = await pdfDoc.save();
      return new Blob([new Uint8Array(unlockedPdfBytes)], { type: 'application/pdf' });
    } catch {
      return null;
    }
  };

  // Method 2: Use qpdf-wasm for proper decryption
  const unlockWithQpdf = async (arrayBuffer: ArrayBuffer, pwd: string): Promise<Blob | null> => {
    const qpdf = qpdfRef.current;
    if (!qpdf) {
      console.error('qpdf not loaded');
      return null;
    }

    try {
      const inputData = new Uint8Array(arrayBuffer);
      const inputPath = '/input.pdf';
      const outputPath = '/output.pdf';

      // Write input file to virtual filesystem
      qpdf.FS.writeFile(inputPath, inputData);

      // Build qpdf arguments
      const args = ['--decrypt'];
      if (pwd) {
        args.push(`--password=${pwd}`);
      }
      args.push(inputPath, outputPath);

      console.log('Running qpdf with args:', args);

      // Run qpdf
      const exitCode = qpdf.callMain(args);
      console.log('qpdf exit code:', exitCode);

      if (exitCode === 0 || exitCode === 3) { // 3 = warnings but success
        // Read output file
        const outputData = qpdf.FS.readFile(outputPath);
        
        // Cleanup
        try {
          qpdf.FS.unlink(inputPath);
          qpdf.FS.unlink(outputPath);
        } catch {
          // Ignore cleanup errors
        }

        return new Blob([new Uint8Array(outputData)], { type: 'application/pdf' });
      }

      // Cleanup on failure
      try {
        qpdf.FS.unlink(inputPath);
      } catch {
        // Ignore
      }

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
    setStatusText('Reading file...');

    try {
      const arrayBuffer = await file.arrayBuffer();
      const outputFilename = file.name.replace('.pdf', '_unlocked.pdf');

      // Method 1: Try pdf-lib first (fast, preserves text)
      setStatusText('Trying quick unlock...');
      let blob = await unlockWithPdfLib(arrayBuffer);
      
      if (blob) {
        // Verify the PDF is actually unlocked by trying to read it
        try {
          const testBuffer = await blob.arrayBuffer();
          await PDFDocument.load(testBuffer);
          downloadBlob(blob, outputFilename);
          setStatus('success');
          return;
        } catch {
          // PDF-lib output didn't work, continue to qpdf
          blob = null;
        }
      }

      // Method 2: Use qpdf-wasm (handles all encryption types)
      if (qpdfReady && qpdfRef.current) {
        setStatusText('Decrypting with QPDF engine...');
        blob = await unlockWithQpdf(arrayBuffer, password);
        
        if (blob) {
          downloadBlob(blob, outputFilename);
          setStatus('success');
          return;
        }
      }

      // If we get here, nothing worked
      setStatus('error');
      if (!password) {
        setErrorMessage('This PDF is password protected. Please enter the password and try again.');
      } else if (!qpdfReady) {
        setErrorMessage('PDF decryption engine is still loading. Please wait a moment and try again.');
      } else {
        setErrorMessage('Could not unlock this PDF. The password may be incorrect.');
      }
    } catch (error) {
      console.error('Unlock failed:', error);
      setStatus('error');
      setErrorMessage('An error occurred while processing the PDF. Please try again.');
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
    <main className="min-h-screen bg-gradient-to-br from-red-500 to-red-600">
      {/* Header */}
      <header className="bg-white/10 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
          <h1 className="text-2xl font-bold text-white">🔓 PDF Unlocker</h1>
          {qpdfReady && (
            <span className="text-xs text-white/60 bg-white/10 px-2 py-1 rounded">
              ✓ QPDF Engine Ready
            </span>
          )}
        </div>
      </header>

      {/* Main Content */}
      <div className="max-w-4xl mx-auto px-4 py-12">
        {/* Title Section */}
        <div className="text-center mb-10">
          <h2 className="text-4xl font-bold text-white mb-4">
            Unlock PDF
          </h2>
          <p className="text-xl text-white/90">
            Remove PDF password security, giving you the freedom to use your PDFs as you want.
          </p>
        </div>

        {/* Upload Card */}
        <div className="bg-white rounded-3xl shadow-2xl p-8">
          {status === 'success' ? (
            <div className="text-center py-12">
              <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
                <svg className="w-10 h-10 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h3 className="text-2xl font-bold text-gray-800 mb-2">PDF Unlocked!</h3>
              <p className="text-gray-600 mb-6">Your file has been downloaded.</p>
              <button
                onClick={reset}
                className="px-8 py-3 bg-red-500 text-white rounded-lg font-medium hover:bg-red-600 transition"
              >
                Unlock Another PDF
              </button>
            </div>
          ) : !file ? (
            <div
              className={`border-3 border-dashed rounded-2xl p-12 text-center transition-all ${
                isDragging 
                  ? 'border-red-500 bg-red-50' 
                  : 'border-gray-300 hover:border-red-400'
              }`}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
            >
              <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
              </div>
              <label className="cursor-pointer">
                <span className="px-8 py-3 bg-red-500 text-white rounded-lg font-medium hover:bg-red-600 transition inline-block mb-4">
                  Select PDF file
                </span>
                <input
                  type="file"
                  accept=".pdf"
                  onChange={handleFileSelect}
                  className="hidden"
                />
              </label>
              <p className="text-gray-500">or drop PDF here</p>
            </div>
          ) : (
            <div className="py-8">
              {/* File Info */}
              <div className="flex items-center gap-4 p-4 bg-gray-50 rounded-xl mb-6">
                <div className="w-12 h-12 bg-red-100 rounded-lg flex items-center justify-center">
                  <svg className="w-6 h-6 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                </div>
                <div className="flex-1">
                  <p className="font-medium text-gray-800">{file.name}</p>
                  <p className="text-sm text-gray-500">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                </div>
                <button
                  onClick={reset}
                  className="p-2 text-gray-400 hover:text-gray-600"
                  disabled={status === 'processing'}
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              {/* Password Input */}
              <div className="mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  PDF Password (if required)
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password if the PDF is password protected"
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent text-gray-800"
                  disabled={status === 'processing'}
                />
              </div>

              {/* Status Text */}
              {status === 'processing' && statusText && (
                <div className="mb-6 text-center text-gray-600">
                  {statusText}
                </div>
              )}

              {/* Error Message */}
              {status === 'error' && (
                <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg">
                  <p className="text-red-700">{errorMessage}</p>
                </div>
              )}

              {/* Unlock Button */}
              <button
                onClick={unlockPdf}
                disabled={status === 'processing'}
                className="w-full py-4 bg-red-500 text-white rounded-xl font-semibold text-lg hover:bg-red-600 transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {status === 'processing' ? (
                  <>
                    <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    Processing...
                  </>
                ) : (
                  <>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z" />
                    </svg>
                    Unlock PDF
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Features */}
        <div className="grid md:grid-cols-3 gap-6 mt-12">
          <div className="bg-white/10 backdrop-blur-sm rounded-xl p-6 text-white">
            <div className="w-12 h-12 bg-white/20 rounded-lg flex items-center justify-center mb-4">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
            </div>
            <h3 className="font-semibold text-lg mb-2">100% Secure</h3>
            <p className="text-white/80 text-sm">Your files are processed locally in your browser. Nothing is uploaded to any server.</p>
          </div>
          <div className="bg-white/10 backdrop-blur-sm rounded-xl p-6 text-white">
            <div className="w-12 h-12 bg-white/20 rounded-lg flex items-center justify-center mb-4">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            <h3 className="font-semibold text-lg mb-2">Powerful Engine</h3>
            <p className="text-white/80 text-sm">Powered by QPDF via WebAssembly. Handles all encryption types.</p>
          </div>
          <div className="bg-white/10 backdrop-blur-sm rounded-xl p-6 text-white">
            <div className="w-12 h-12 bg-white/20 rounded-lg flex items-center justify-center mb-4">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 10-9.78 2.096A4.001 4.001 0 003 15z" />
              </svg>
            </div>
            <h3 className="font-semibold text-lg mb-2">Free Forever</h3>
            <p className="text-white/80 text-sm">No limits, no sign-up required. Unlock as many PDFs as you want.</p>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="bg-black/20 mt-16 py-6">
        <div className="max-w-6xl mx-auto px-4 text-center text-white/60 text-sm">
          Built by <a href="https://github.com/sageships" className="underline hover:text-white">Sage</a>
        </div>
      </footer>
    </main>
  );
}
