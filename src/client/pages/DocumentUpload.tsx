import { useState, useCallback } from 'react';
import { Link } from 'react-router-dom';

const REGISTER_TYPES = [
  { value: 'baptism', label: 'Baptismal Register' },
  { value: 'first_communion', label: 'First Communion Register' },
  { value: 'confirmation', label: 'Confirmation Register' },
  { value: 'marriage', label: 'Marriage Register' },
  { value: 'death', label: 'Death Register' },
];

interface UploadFormData {
  registerType: string;
  firstPageDate: string;
  lastPageDate: string;
  firstEntryNumber: string;
  lastEntryNumber: string;
  bookVolume: string;
  bookYears: string;
  description: string;
}

interface DocumentUpload {
  id: string;
  registerType: string;
  originalFilename: string;
  status: string;
  pageCount: number | null;
  recordsExtracted: number;
  recordsFlagged: number;
  bookVolume: string | null;
  bookYears: string | null;
  createdAt: string;
}

export default function DocumentUpload() {
  const [file, setFile] = useState<File | null>(null);
  const [formData, setFormData] = useState<UploadFormData>({
    registerType: '',
    firstPageDate: '',
    lastPageDate: '',
    firstEntryNumber: '',
    lastEntryNumber: '',
    bookVolume: '',
    bookYears: '',
    description: '',
  });
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [uploads, setUploads] = useState<DocumentUpload[]>([]);
  const [loadingUploads, setLoadingUploads] = useState(true);
  const [dragActive, setDragActive] = useState(false);

  // Load existing uploads
  const loadUploads = useCallback(async () => {
    try {
      const res = await fetch('/api/documents/uploads');
      if (res.ok) {
        const data = await res.json();
        setUploads(data.data);
      }
    } catch (err) {
      console.error('Failed to load uploads:', err);
    } finally {
      setLoadingUploads(false);
    }
  }, []);

  useState(() => {
    loadUploads();
  });

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const droppedFile = e.dataTransfer.files[0];
      if (isValidFile(droppedFile)) {
        setFile(droppedFile);
        setError('');
      } else {
        setError('Invalid file type. Please upload a PDF or image file (PNG, JPG, TIFF).');
      }
    }
  };

  const isValidFile = (file: File) => {
    const validTypes = ['application/pdf', 'image/png', 'image/jpeg', 'image/tiff'];
    return validTypes.includes(file.type);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      if (isValidFile(selectedFile)) {
        setFile(selectedFile);
        setError('');
      } else {
        setError('Invalid file type. Please upload a PDF or image file (PNG, JPG, TIFF).');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!file) {
      setError('Please select a file to upload.');
      return;
    }

    if (!formData.registerType) {
      setError('Please select which register book this document contains.');
      return;
    }

    setUploading(true);

    try {
      const formDataObj = new FormData();
      formDataObj.append('document', file);
      formDataObj.append('registerType', formData.registerType);
      if (formData.firstPageDate) formDataObj.append('firstPageDate', formData.firstPageDate);
      if (formData.lastPageDate) formDataObj.append('lastPageDate', formData.lastPageDate);
      if (formData.firstEntryNumber) formDataObj.append('firstEntryNumber', formData.firstEntryNumber);
      if (formData.lastEntryNumber) formDataObj.append('lastEntryNumber', formData.lastEntryNumber);
      if (formData.bookVolume) formDataObj.append('bookVolume', formData.bookVolume);
      if (formData.bookYears) formDataObj.append('bookYears', formData.bookYears);
      if (formData.description) formDataObj.append('description', formData.description);

      const res = await fetch('/api/documents/uploads', {
        method: 'POST',
        body: formDataObj,
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Upload failed');
      }

      const uploadData = await res.json();
      setSuccess(`Document uploaded successfully! File: ${uploadData.originalFilename}`);
      setFile(null);
      setFormData({
        registerType: '',
        firstPageDate: '',
        lastPageDate: '',
        firstEntryNumber: '',
        lastEntryNumber: '',
        bookVolume: '',
        bookYears: '',
        description: '',
      });

      // Refresh uploads list
      loadUploads();

      // Start processing
      await fetch(`/api/documents/uploads/${uploadData.id}/process`, { method: 'POST' });
    } catch (err: any) {
      setError(err.message || 'Failed to upload document');
    } finally {
      setUploading(false);
    }
  };

  const startProcessing = async (uploadId: string) => {
    try {
      await fetch(`/api/documents/uploads/${uploadId}/process`, { method: 'POST' });
      loadUploads();
    } catch (err) {
      console.error('Failed to start processing:', err);
    }
  };

  const getStatusBadge = (status: string) => {
    const styles: Record<string, string> = {
      pending: 'bg-yellow-100 text-yellow-800',
      processing: 'bg-blue-100 text-blue-800',
      completed: 'bg-green-100 text-green-800',
      failed: 'bg-red-100 text-red-800',
    };
    return styles[status] || 'bg-gray-100 text-gray-800';
  };

  const getRegisterLabel = (type: string) => {
    const found = REGISTER_TYPES.find(r => r.value === type);
    return found ? found.label : type;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Document Scanning & OCR</h1>
          <p className="mt-1 text-sm text-gray-500">
            Upload scanned sacramental record books for OCR processing
          </p>
        </div>
        <Link
          to="/documents/review"
          className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 hover:bg-indigo-700"
        >
          Review Queue
        </Link>
      </div>

      {/* Upload Form */}
      <div className="bg-white shadow rounded-lg p-6">
        <h2 className="text-lg font-medium text-gray-900 mb-4">Upload New Document</h2>

        {error && (
          <div className="mb-4 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
            {error}
          </div>
        )}

        {success && (
          <div className="mb-4 bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded">
            {success}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Register Type Selection */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Register Book Type <span className="text-red-500">*</span>
            </label>
            <select
              value={formData.registerType}
              onChange={(e) => setFormData({ ...formData, registerType: e.target.value })}
              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm"
              required
            >
              <option value="">Select register type...</option>
              {REGISTER_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </div>

          {/* File Drop Zone */}
          <div
            className={`relative border-2 border-dashed rounded-lg p-8 text-center ${
              dragActive
                ? 'border-indigo-500 bg-indigo-50'
                : file
                ? 'border-green-500 bg-green-50'
                : 'border-gray-300 hover:border-gray-400'
            }`}
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
          >
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.tiff,.tif"
              onChange={handleFileChange}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
            {file ? (
              <div className="text-green-700">
                <svg className="mx-auto h-12 w-12 mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <p className="font-medium">{file.name}</p>
                <p className="text-sm">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                <p className="text-sm mt-2">Click or drag to replace</p>
              </div>
            ) : (
              <div className="text-gray-500">
                <svg className="mx-auto h-12 w-12 mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
                <p className="font-medium">Drop your scanned document here</p>
                <p className="text-sm">or click to browse</p>
                <p className="text-xs mt-2">PDF, PNG, JPG, or TIFF up to 100MB</p>
              </div>
            )}
          </div>

          {/* Book Identification */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700">Book Volume</label>
              <input
                type="text"
                value={formData.bookVolume}
                onChange={(e) => setFormData({ ...formData, bookVolume: e.target.value })}
                placeholder="e.g., Volume 3"
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700">Book Years</label>
              <input
                type="text"
                value={formData.bookYears}
                onChange={(e) => setFormData({ ...formData, bookYears: e.target.value })}
                placeholder="e.g., 1950-1975"
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm"
              />
            </div>
          </div>

          {/* Page Range Identification */}
          <div className="bg-gray-50 rounded-lg p-4">
            <h3 className="text-sm font-medium text-gray-700 mb-3">Page Range (for locating records)</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-600">First Page Date</label>
                <input
                  type="text"
                  value={formData.firstPageDate}
                  onChange={(e) => setFormData({ ...formData, firstPageDate: e.target.value })}
                  placeholder="e.g., January 1950"
                  className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600">Last Page Date</label>
                <input
                  type="text"
                  value={formData.lastPageDate}
                  onChange={(e) => setFormData({ ...formData, lastPageDate: e.target.value })}
                  placeholder="e.g., December 1975"
                  className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600">First Entry Number</label>
                <input
                  type="text"
                  value={formData.firstEntryNumber}
                  onChange={(e) => setFormData({ ...formData, firstEntryNumber: e.target.value })}
                  placeholder="e.g., 1"
                  className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600">Last Entry Number</label>
                <input
                  type="text"
                  value={formData.lastEntryNumber}
                  onChange={(e) => setFormData({ ...formData, lastEntryNumber: e.target.value })}
                  placeholder="e.g., 500"
                  className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm"
                />
              </div>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-medium text-gray-700">Description (optional)</label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              rows={2}
              placeholder="Any additional notes about this document..."
              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={uploading || !file || !formData.registerType}
            className="w-full inline-flex justify-center py-3 px-4 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {uploading ? (
              <>
                <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                Uploading...
              </>
            ) : (
              'Upload & Start OCR Processing'
            )}
          </button>
        </form>
      </div>

      {/* Recent Uploads */}
      <div className="bg-white shadow rounded-lg">
        <div className="px-6 py-4 border-b border-gray-200">
          <h2 className="text-lg font-medium text-gray-900">Recent Uploads</h2>
        </div>
        <div className="divide-y divide-gray-200">
          {loadingUploads ? (
            <div className="px-6 py-8 text-center text-gray-500">Loading...</div>
          ) : uploads.length === 0 ? (
            <div className="px-6 py-8 text-center text-gray-500">No documents uploaded yet</div>
          ) : (
            uploads.map((upload) => (
              <div key={upload.id} className="px-6 py-4 flex items-center justify-between">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center space-x-3">
                    <p className="text-sm font-medium text-gray-900 truncate">
                      {upload.originalFilename}
                    </p>
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusBadge(upload.status)}`}>
                      {upload.status}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center space-x-4 text-sm text-gray-500">
                    <span>{getRegisterLabel(upload.registerType)}</span>
                    {upload.bookVolume && <span>Vol. {upload.bookVolume}</span>}
                    {upload.bookYears && <span>{upload.bookYears}</span>}
                    {upload.pageCount && <span>{upload.pageCount} pages</span>}
                  </div>
                  {upload.status === 'completed' && (
                    <div className="mt-1 text-sm">
                      <span className="text-green-600">{upload.recordsExtracted} extracted</span>
                      {upload.recordsFlagged > 0 && (
                        <span className="text-yellow-600 ml-3">{upload.recordsFlagged} need review</span>
                      )}
                    </div>
                  )}
                </div>
                <div className="ml-4 flex items-center space-x-2">
                  {upload.status === 'pending' && (
                    <button
                      onClick={() => startProcessing(upload.id)}
                      className="text-sm text-indigo-600 hover:text-indigo-900"
                    >
                      Start Processing
                    </button>
                  )}
                  {upload.status === 'completed' && upload.recordsFlagged > 0 && (
                    <Link
                      to={`/documents/review?uploadId=${upload.id}`}
                      className="text-sm text-indigo-600 hover:text-indigo-900"
                    >
                      Review Items
                    </Link>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
