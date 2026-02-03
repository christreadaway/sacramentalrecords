import { useState } from 'react';
import api from '../utils/api';
import type { SacramentType, MinisterType } from '../types';
import { SACRAMENT_LABELS } from '../types';

interface PreviewData {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  newPersons: number;
  existingPersons: number;
  data: any[];
}

interface ImportResult {
  success: boolean;
  totalProcessed: number;
  personsCreated: number;
  eventsCreated: number;
  errors: { row: number; error: string }[];
}

export default function ImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [sacramentType, setSacramentType] = useState<SacramentType>('first_communion');
  const [church, setChurch] = useState('');
  const [churchCity, setChurchCity] = useState('');
  const [minister, setMinister] = useState('');
  const [ministerType, setMinisterType] = useState<MinisterType>('priest');

  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      setFile(selectedFile);
      setPreview(null);
      setResult(null);
      setError(null);
    }
  };

  const handlePreview = async () => {
    if (!file) return;

    setLoading(true);
    setError(null);
    setPreview(null);

    try {
      const data = await api.previewImport(file, sacramentType) as PreviewData;
      setPreview(data);
    } catch (err: any) {
      setError(err.message);
    }

    setLoading(false);
  };

  const handleImport = async () => {
    if (!file || !church || !minister) return;

    setLoading(true);
    setError(null);

    try {
      const data = await api.executeImport(file, sacramentType, church, churchCity, minister, ministerType) as ImportResult;
      setResult(data);
      setPreview(null);
    } catch (err: any) {
      setError(err.message);
    }

    setLoading(false);
  };

  const handleDownloadTemplate = () => {
    api.downloadTemplate(sacramentType);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Batch Import</h1>
        <p className="text-gray-600">Import sacramental records from CSV or Excel files</p>
      </div>

      {/* Instructions */}
      <div className="card bg-blue-50">
        <h2 className="text-lg font-semibold text-blue-900 mb-2">Instructions</h2>
        <ol className="list-decimal list-inside text-blue-800 space-y-1 text-sm">
          <li>Download the template for the sacrament type you want to import</li>
          <li>Fill in the data following the template format</li>
          <li>Upload the file and preview the data</li>
          <li>Review the preview, then execute the import</li>
        </ol>
      </div>

      {/* Configuration */}
      <div className="card">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Import Configuration</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="label">Sacrament Type *</label>
            <select
              value={sacramentType}
              onChange={(e) => setSacramentType(e.target.value as SacramentType)}
              className="input"
            >
              <option value="baptism">Baptism</option>
              <option value="first_communion">First Communion</option>
              <option value="confirmation">Confirmation</option>
            </select>
          </div>

          <div>
            <label className="label">Template</label>
            <button onClick={handleDownloadTemplate} className="btn btn-secondary w-full">
              Download {SACRAMENT_LABELS[sacramentType]} Template
            </button>
          </div>

          <div>
            <label className="label">Church *</label>
            <input
              type="text"
              value={church}
              onChange={(e) => setChurch(e.target.value)}
              placeholder="e.g., St. Michael the Archangel"
              className="input"
            />
          </div>

          <div>
            <label className="label">City</label>
            <input
              type="text"
              value={churchCity}
              onChange={(e) => setChurchCity(e.target.value)}
              placeholder="e.g., Austin"
              className="input"
            />
          </div>

          <div>
            <label className="label">Minister *</label>
            <input
              type="text"
              value={minister}
              onChange={(e) => setMinister(e.target.value)}
              placeholder="e.g., Fr. John Smith"
              className="input"
            />
          </div>

          <div>
            <label className="label">Minister Type *</label>
            <select
              value={ministerType}
              onChange={(e) => setMinisterType(e.target.value as MinisterType)}
              className="input"
            >
              <option value="priest">Priest</option>
              <option value="deacon">Deacon</option>
              <option value="bishop">Bishop</option>
            </select>
          </div>
        </div>
      </div>

      {/* File upload */}
      <div className="card">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Upload File</h2>

        <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center">
          <input
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={handleFileChange}
            className="hidden"
            id="file-upload"
          />
          <label htmlFor="file-upload" className="cursor-pointer">
            <svg className="mx-auto h-12 w-12 text-gray-400" stroke="currentColor" fill="none" viewBox="0 0 48 48">
              <path d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <p className="mt-2 text-sm text-gray-600">
              <span className="text-church-navy hover:underline font-medium">Click to upload</span> or drag and drop
            </p>
            <p className="mt-1 text-xs text-gray-500">CSV, XLS, XLSX up to 10MB</p>
          </label>
        </div>

        {file && (
          <div className="mt-4 p-3 bg-gray-50 rounded flex items-center justify-between">
            <div>
              <span className="font-medium">{file.name}</span>
              <span className="text-gray-500 text-sm ml-2">({(file.size / 1024).toFixed(1)} KB)</span>
            </div>
            <button onClick={handlePreview} disabled={loading} className="btn btn-primary">
              {loading ? 'Processing...' : 'Preview Import'}
            </button>
          </div>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="card bg-red-50 border border-red-200">
          <h3 className="font-semibold text-red-700">Error</h3>
          <p className="text-red-600 mt-1">{error}</p>
        </div>
      )}

      {/* Preview */}
      {preview && (
        <div className="card">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Preview</h2>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
            <div className="text-center p-3 bg-gray-50 rounded">
              <div className="text-2xl font-bold text-gray-900">{preview.totalRows}</div>
              <div className="text-sm text-gray-500">Total Rows</div>
            </div>
            <div className="text-center p-3 bg-green-50 rounded">
              <div className="text-2xl font-bold text-green-600">{preview.validRows}</div>
              <div className="text-sm text-gray-500">Valid</div>
            </div>
            <div className="text-center p-3 bg-red-50 rounded">
              <div className="text-2xl font-bold text-red-600">{preview.invalidRows}</div>
              <div className="text-sm text-gray-500">Invalid</div>
            </div>
            <div className="text-center p-3 bg-blue-50 rounded">
              <div className="text-2xl font-bold text-blue-600">{preview.newPersons}</div>
              <div className="text-sm text-gray-500">New Persons</div>
            </div>
            <div className="text-center p-3 bg-purple-50 rounded">
              <div className="text-2xl font-bold text-purple-600">{preview.existingPersons}</div>
              <div className="text-sm text-gray-500">Existing</div>
            </div>
          </div>

          {/* Sample data */}
          <div className="overflow-x-auto mb-6">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-3 py-2 text-left">Row</th>
                  <th className="px-3 py-2 text-left">Name</th>
                  <th className="px-3 py-2 text-left">DOB</th>
                  <th className="px-3 py-2 text-left">Sacrament Date</th>
                  <th className="px-3 py-2 text-left">Status</th>
                  <th className="px-3 py-2 text-left">Errors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {preview.data.slice(0, 10).map((row, i) => (
                  <tr key={i} className={row.errors?.length > 0 ? 'bg-red-50' : ''}>
                    <td className="px-3 py-2">{row.rowNumber}</td>
                    <td className="px-3 py-2">{row.firstName} {row.lastName}</td>
                    <td className="px-3 py-2">{row.dateOfBirth}</td>
                    <td className="px-3 py-2">{row.sacramentDate}</td>
                    <td className="px-3 py-2">
                      {row.isNewPerson ? (
                        <span className="badge bg-blue-100 text-blue-800">New</span>
                      ) : (
                        <span className="badge bg-green-100 text-green-800">Existing</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-red-600">
                      {row.errors?.join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {preview.data.length > 10 && (
              <p className="text-sm text-gray-500 mt-2">Showing first 10 of {preview.data.length} rows</p>
            )}
          </div>

          {/* Import button */}
          {preview.validRows > 0 && (
            <div className="flex justify-end gap-4">
              <button onClick={() => setPreview(null)} className="btn btn-secondary">
                Cancel
              </button>
              <button
                onClick={handleImport}
                disabled={loading || !church || !minister}
                className="btn btn-success"
              >
                {loading ? 'Importing...' : `Import ${preview.validRows} Records`}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Result */}
      {result && (
        <div className={`card ${result.success ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'} border`}>
          <h2 className="text-lg font-semibold mb-4">
            {result.success ? 'Import Completed' : 'Import Completed with Errors'}
          </h2>

          <div className="grid grid-cols-3 gap-4 mb-4">
            <div className="text-center p-3 bg-white rounded">
              <div className="text-2xl font-bold">{result.totalProcessed}</div>
              <div className="text-sm text-gray-500">Processed</div>
            </div>
            <div className="text-center p-3 bg-white rounded">
              <div className="text-2xl font-bold text-green-600">{result.eventsCreated}</div>
              <div className="text-sm text-gray-500">Events Created</div>
            </div>
            <div className="text-center p-3 bg-white rounded">
              <div className="text-2xl font-bold text-blue-600">{result.personsCreated}</div>
              <div className="text-sm text-gray-500">New Persons</div>
            </div>
          </div>

          {result.errors.length > 0 && (
            <div className="mt-4">
              <h3 className="font-medium text-red-700 mb-2">Errors ({result.errors.length})</h3>
              <ul className="text-sm text-red-600 space-y-1">
                {result.errors.map((err, i) => (
                  <li key={i}>Row {err.row}: {err.error}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-4 flex gap-4">
            <button
              onClick={() => {
                setResult(null);
                setFile(null);
              }}
              className="btn btn-primary"
            >
              Import More
            </button>
            <a href="/registers/first_communion" className="btn btn-secondary">
              View Register
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
