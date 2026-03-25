import { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

const REGISTER_TYPES = [
  { value: 'baptism', label: 'Baptismal Register' },
  { value: 'first_communion', label: 'First Communion Register' },
  { value: 'confirmation', label: 'Confirmation Register' },
  { value: 'marriage', label: 'Marriage Register' },
  { value: 'death', label: 'Death Register' },
];

interface ReviewItem {
  id: string;
  documentUploadId: string;
  pageNumber: number;
  entryNumberOnPage: string | null;
  registerType: string;
  rawOcrText: string;
  confidenceScore: number | null;
  extractedData: any;
  flaggedFields: string[];
  flagReason: string;
  status: string;
  originalFilename: string;
  bookVolume: string | null;
  bookYears: string | null;
  createdAt: string;
}

interface Stats {
  pending: number;
  inReview: number;
  resolved: number;
  createdRecords: number;
  skipped: number;
  byRegisterType: { register_type: string; count: number }[];
}

export default function ReviewQueue() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedItem, setSelectedItem] = useState<ReviewItem | null>(null);
  const [editedData, setEditedData] = useState<any>({});
  const [saving, setSaving] = useState(false);

  const uploadId = searchParams.get('uploadId');
  const registerType = searchParams.get('registerType');
  const status = searchParams.get('status') || 'pending';

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('status', status);
      if (uploadId) params.set('uploadId', uploadId);
      if (registerType) params.set('registerType', registerType);

      const res = await fetch(`/api/documents/review-queue?${params}`);
      if (res.ok) {
        const data = await res.json();
        setItems(data.data);
      }
    } catch (err) {
      console.error('Failed to load review items:', err);
    } finally {
      setLoading(false);
    }
  }, [status, uploadId, registerType]);

  const loadStats = useCallback(async () => {
    try {
      const res = await fetch('/api/documents/stats');
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } catch (err) {
      console.error('Failed to load stats:', err);
    }
  }, []);

  useEffect(() => {
    loadItems();
    loadStats();
  }, [loadItems, loadStats]);

  const selectItem = (item: ReviewItem) => {
    setSelectedItem(item);
    setEditedData(item.extractedData || {});
  };

  const saveCorrections = async () => {
    if (!selectedItem) return;
    setSaving(true);

    try {
      const res = await fetch(`/api/documents/review-queue/${selectedItem.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          correctedData: editedData,
          status: 'in_review',
        }),
      });

      if (res.ok) {
        loadItems();
        loadStats();
      }
    } catch (err) {
      console.error('Failed to save corrections:', err);
    } finally {
      setSaving(false);
    }
  };

  const createRecord = async () => {
    if (!selectedItem) return;
    setSaving(true);

    try {
      const res = await fetch(`/api/documents/review-queue/${selectedItem.id}/create-record`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          personData: {
            firstName: editedData.firstName || '',
            middleName: editedData.middleName || '',
            lastName: editedData.lastName || '',
            maidenName: editedData.maidenName || '',
            dateOfBirth: editedData.dateOfBirth || '',
            placeOfBirth: editedData.placeOfBirth || '',
            fatherName: editedData.fatherName || '',
            motherMaidenName: editedData.motherMaidenName || '',
            baptismDate: selectedItem.registerType === 'baptism' ? editedData.date : null,
            baptismChurch: selectedItem.registerType === 'baptism' ? editedData.church : null,
            baptismMinister: selectedItem.registerType === 'baptism' ? editedData.minister : null,
            baptismSponsors: editedData.sponsors || '',
            isBaptizedHere: true,
          },
          eventData: {
            date: editedData.date || '',
            church: editedData.church || '',
            churchCity: editedData.churchCity || '',
            minister: editedData.minister || '',
            ministerType: editedData.ministerType || 'priest',
            entryNumber: editedData.entryNumber || '',
            details: {
              sponsors: editedData.sponsors,
              witnesses: editedData.witnesses,
              confirmationName: editedData.confirmationName,
            },
          },
        }),
      });

      if (res.ok) {
        setSelectedItem(null);
        loadItems();
        loadStats();
      }
    } catch (err) {
      console.error('Failed to create record:', err);
    } finally {
      setSaving(false);
    }
  };

  const skipItem = async (reason: string) => {
    if (!selectedItem) return;
    setSaving(true);

    try {
      const res = await fetch(`/api/documents/review-queue/${selectedItem.id}/skip`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });

      if (res.ok) {
        setSelectedItem(null);
        loadItems();
        loadStats();
      }
    } catch (err) {
      console.error('Failed to skip item:', err);
    } finally {
      setSaving(false);
    }
  };

  const getRegisterLabel = (type: string) => {
    const found = REGISTER_TYPES.find(r => r.value === type);
    return found ? found.label : type;
  };

  const getFlagReasonBadge = (reason: string) => {
    const styles: Record<string, string> = {
      low_confidence: 'bg-yellow-100 text-yellow-800',
      illegible: 'bg-red-100 text-red-800',
      incomplete: 'bg-orange-100 text-orange-800',
      validation_error: 'bg-purple-100 text-purple-800',
      manual_review: 'bg-blue-100 text-blue-800',
    };
    const labels: Record<string, string> = {
      low_confidence: 'Low Confidence',
      illegible: 'Illegible',
      incomplete: 'Incomplete Data',
      validation_error: 'Validation Error',
      manual_review: 'Manual Review',
    };
    return {
      style: styles[reason] || 'bg-gray-100 text-gray-800',
      label: labels[reason] || reason,
    };
  };

  return (
    <div className="flex h-[calc(100vh-8rem)]">
      {/* Left Panel - Queue List */}
      <div className="w-1/3 border-r border-gray-200 flex flex-col">
        <div className="p-4 border-b border-gray-200 bg-white">
          <div className="flex items-center justify-between mb-3">
            <h1 className="text-lg font-bold text-gray-900">Review Queue</h1>
            <Link
              to="/documents"
              className="text-sm text-indigo-600 hover:text-indigo-900"
            >
              Upload More
            </Link>
          </div>

          {/* Stats */}
          {stats && (
            <div className="flex space-x-4 text-sm">
              <button
                onClick={() => setSearchParams({ status: 'pending' })}
                className={`px-2 py-1 rounded ${status === 'pending' ? 'bg-yellow-100 text-yellow-800' : 'text-gray-500 hover:bg-gray-100'}`}
              >
                Pending ({stats.pending})
              </button>
              <button
                onClick={() => setSearchParams({ status: 'in_review' })}
                className={`px-2 py-1 rounded ${status === 'in_review' ? 'bg-blue-100 text-blue-800' : 'text-gray-500 hover:bg-gray-100'}`}
              >
                In Review ({stats.inReview})
              </button>
              <button
                onClick={() => setSearchParams({ status: 'created_record' })}
                className={`px-2 py-1 rounded ${status === 'created_record' ? 'bg-green-100 text-green-800' : 'text-gray-500 hover:bg-gray-100'}`}
              >
                Done ({stats.createdRecords})
              </button>
            </div>
          )}

          {/* Filter by Register Type */}
          <div className="mt-3">
            <select
              value={registerType || ''}
              onChange={(e) => {
                const params = new URLSearchParams(searchParams);
                if (e.target.value) {
                  params.set('registerType', e.target.value);
                } else {
                  params.delete('registerType');
                }
                setSearchParams(params);
              }}
              className="block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-sm"
            >
              <option value="">All Register Types</option>
              {REGISTER_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Items List */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-4 text-center text-gray-500">Loading...</div>
          ) : items.length === 0 ? (
            <div className="p-4 text-center text-gray-500">
              No items in queue
            </div>
          ) : (
            <div className="divide-y divide-gray-200">
              {items.map((item) => {
                const badge = getFlagReasonBadge(item.flagReason);
                return (
                  <button
                    key={item.id}
                    onClick={() => selectItem(item)}
                    className={`w-full text-left p-4 hover:bg-gray-50 ${
                      selectedItem?.id === item.id ? 'bg-indigo-50 border-l-4 border-indigo-500' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-gray-900">
                        Page {item.pageNumber}
                      </span>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${badge.style}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-gray-500">
                      {getRegisterLabel(item.registerType)}
                      {item.bookVolume && ` - Vol. ${item.bookVolume}`}
                    </div>
                    <div className="mt-1 text-xs text-gray-500 truncate">
                      {item.originalFilename}
                    </div>
                    {item.extractedData?.firstName && (
                      <div className="mt-1 text-sm text-gray-700">
                        {item.extractedData.firstName} {item.extractedData.lastName}
                      </div>
                    )}
                    {item.confidenceScore !== null && (
                      <div className="mt-1">
                        <div className="flex items-center">
                          <span className="text-xs text-gray-500 mr-2">OCR Confidence:</span>
                          <div className="flex-1 bg-gray-200 rounded-full h-1.5">
                            <div
                              className={`h-1.5 rounded-full ${
                                item.confidenceScore >= 80
                                  ? 'bg-green-500'
                                  : item.confidenceScore >= 60
                                  ? 'bg-yellow-500'
                                  : 'bg-red-500'
                              }`}
                              style={{ width: `${item.confidenceScore}%` }}
                            ></div>
                          </div>
                          <span className="text-xs text-gray-500 ml-2">{Math.round(item.confidenceScore)}%</span>
                        </div>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right Panel - Detail View */}
      <div className="flex-1 flex flex-col bg-gray-50">
        {selectedItem ? (
          <>
            {/* Header */}
            <div className="p-4 border-b border-gray-200 bg-white">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-medium text-gray-900">
                    Review Entry - Page {selectedItem.pageNumber}
                  </h2>
                  <p className="text-sm text-gray-500">
                    {selectedItem.originalFilename}
                    {selectedItem.bookVolume && ` (Vol. ${selectedItem.bookVolume})`}
                    {selectedItem.bookYears && `, ${selectedItem.bookYears}`}
                  </p>
                </div>
                <div className="flex space-x-2">
                  <button
                    onClick={() => skipItem('Cannot read / Illegible')}
                    disabled={saving}
                    className="px-3 py-1.5 border border-gray-300 rounded-md text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                  >
                    Skip
                  </button>
                  <button
                    onClick={saveCorrections}
                    disabled={saving}
                    className="px-3 py-1.5 border border-indigo-300 rounded-md text-sm text-indigo-700 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50"
                  >
                    Save Draft
                  </button>
                  <button
                    onClick={createRecord}
                    disabled={saving || !editedData.firstName || !editedData.lastName}
                    className="px-4 py-1.5 border border-transparent rounded-md text-sm text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50"
                  >
                    Create Record
                  </button>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              <div className="grid grid-cols-2 gap-4">
                {/* OCR Raw Text */}
                <div className="bg-white rounded-lg shadow p-4">
                  <h3 className="text-sm font-medium text-gray-900 mb-2">OCR Extracted Text</h3>
                  <pre className="text-xs text-gray-600 whitespace-pre-wrap bg-gray-50 p-3 rounded max-h-64 overflow-y-auto font-mono">
                    {selectedItem.rawOcrText || 'No text extracted'}
                  </pre>
                  {selectedItem.flaggedFields && selectedItem.flaggedFields.length > 0 && (
                    <div className="mt-3">
                      <p className="text-xs font-medium text-gray-700">Fields needing attention:</p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {selectedItem.flaggedFields.map((field) => (
                          <span key={field} className="inline-flex items-center px-2 py-0.5 rounded text-xs bg-yellow-100 text-yellow-800">
                            {field}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Editable Fields */}
                <div className="bg-white rounded-lg shadow p-4">
                  <h3 className="text-sm font-medium text-gray-900 mb-3">Corrected Data</h3>
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-gray-700">First Name *</label>
                        <input
                          type="text"
                          value={editedData.firstName || ''}
                          onChange={(e) => setEditedData({ ...editedData, firstName: e.target.value })}
                          className={`mt-1 block w-full rounded-md shadow-sm text-sm ${
                            selectedItem.flaggedFields?.includes('firstName')
                              ? 'border-yellow-300 focus:border-yellow-500 focus:ring-yellow-500'
                              : 'border-gray-300 focus:border-indigo-500 focus:ring-indigo-500'
                          }`}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700">Last Name *</label>
                        <input
                          type="text"
                          value={editedData.lastName || ''}
                          onChange={(e) => setEditedData({ ...editedData, lastName: e.target.value })}
                          className={`mt-1 block w-full rounded-md shadow-sm text-sm ${
                            selectedItem.flaggedFields?.includes('lastName')
                              ? 'border-yellow-300 focus:border-yellow-500 focus:ring-yellow-500'
                              : 'border-gray-300 focus:border-indigo-500 focus:ring-indigo-500'
                          }`}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-gray-700">Middle Name</label>
                      <input
                        type="text"
                        value={editedData.middleName || ''}
                        onChange={(e) => setEditedData({ ...editedData, middleName: e.target.value })}
                        className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-sm"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-gray-700">Date *</label>
                        <input
                          type="text"
                          value={editedData.date || ''}
                          onChange={(e) => setEditedData({ ...editedData, date: e.target.value })}
                          placeholder="MM/DD/YYYY"
                          className={`mt-1 block w-full rounded-md shadow-sm text-sm ${
                            selectedItem.flaggedFields?.includes('date')
                              ? 'border-yellow-300 focus:border-yellow-500 focus:ring-yellow-500'
                              : 'border-gray-300 focus:border-indigo-500 focus:ring-indigo-500'
                          }`}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700">Entry Number</label>
                        <input
                          type="text"
                          value={editedData.entryNumber || ''}
                          onChange={(e) => setEditedData({ ...editedData, entryNumber: e.target.value })}
                          className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-gray-700">Minister</label>
                      <input
                        type="text"
                        value={editedData.minister || ''}
                        onChange={(e) => setEditedData({ ...editedData, minister: e.target.value })}
                        className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-sm"
                      />
                    </div>

                    {/* Sacrament-specific fields */}
                    {selectedItem.registerType === 'baptism' && (
                      <>
                        <div>
                          <label className="block text-xs font-medium text-gray-700">Godparents/Sponsors</label>
                          <input
                            type="text"
                            value={editedData.sponsors || ''}
                            onChange={(e) => setEditedData({ ...editedData, sponsors: e.target.value })}
                            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-sm"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-gray-700">Father's Name</label>
                            <input
                              type="text"
                              value={editedData.fatherName || ''}
                              onChange={(e) => setEditedData({ ...editedData, fatherName: e.target.value })}
                              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-700">Mother's Maiden Name</label>
                            <input
                              type="text"
                              value={editedData.motherMaidenName || ''}
                              onChange={(e) => setEditedData({ ...editedData, motherMaidenName: e.target.value })}
                              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-sm"
                            />
                          </div>
                        </div>
                      </>
                    )}

                    {selectedItem.registerType === 'confirmation' && (
                      <>
                        <div>
                          <label className="block text-xs font-medium text-gray-700">Confirmation Name</label>
                          <input
                            type="text"
                            value={editedData.confirmationName || ''}
                            onChange={(e) => setEditedData({ ...editedData, confirmationName: e.target.value })}
                            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-700">Sponsor</label>
                          <input
                            type="text"
                            value={editedData.sponsors || ''}
                            onChange={(e) => setEditedData({ ...editedData, sponsors: e.target.value })}
                            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-sm"
                          />
                        </div>
                      </>
                    )}

                    {selectedItem.registerType === 'marriage' && (
                      <>
                        <div>
                          <label className="block text-xs font-medium text-gray-700">Spouse Name</label>
                          <input
                            type="text"
                            value={editedData.spouseName || ''}
                            onChange={(e) => setEditedData({ ...editedData, spouseName: e.target.value })}
                            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-700">Witnesses</label>
                          <input
                            type="text"
                            value={editedData.witnesses || ''}
                            onChange={(e) => setEditedData({ ...editedData, witnesses: e.target.value })}
                            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-sm"
                          />
                        </div>
                      </>
                    )}

                    {selectedItem.registerType === 'death' && (
                      <>
                        <div>
                          <label className="block text-xs font-medium text-gray-700">Date of Death</label>
                          <input
                            type="text"
                            value={editedData.dateOfDeath || ''}
                            onChange={(e) => setEditedData({ ...editedData, dateOfDeath: e.target.value })}
                            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-700">Place of Burial</label>
                          <input
                            type="text"
                            value={editedData.placeOfBurial || ''}
                            onChange={(e) => setEditedData({ ...editedData, placeOfBurial: e.target.value })}
                            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-sm"
                          />
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-gray-500">
            <div className="text-center">
              <svg className="mx-auto h-12 w-12 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <h3 className="mt-2 text-sm font-medium text-gray-900">Select an item to review</h3>
              <p className="mt-1 text-sm text-gray-500">
                Choose an entry from the queue to correct and create a record
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
