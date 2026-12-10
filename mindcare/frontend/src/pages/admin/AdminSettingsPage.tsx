import React, { useEffect, useState } from 'react';
import { BellRing, BrainCircuit, Plus, Trash2 } from 'lucide-react';
import { PSYCHOLOGY_PORTAL_FULL_NAME } from '@shared/constants';
import { SEED_AI_TRAINING_DATA } from '@shared/seedDefaults';
import { RoleGuard } from '../../components/RoleGuard';
import { mindCareApi } from '../../services/api';
import type { AITrainingEntry, AdminSettings, ConsentVersion } from '@shared/types';

function AdminSettingsInner() {
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [consent, setConsent] = useState<ConsentVersion | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingConsent, setSavingConsent] = useState(false);
  const [checkingReminder, setCheckingReminder] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    mindCareApi
      .getAdminSettings()
      .then((res) => {
        setSettings({
          ...res.settings,
          aiTrainingDataset:
            res.settings.aiTrainingDataset && res.settings.aiTrainingDataset.length > 0
              ? res.settings.aiTrainingDataset
              : SEED_AI_TRAINING_DATA
        });
        setConsent(res.consentVersion);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Không thể tải cấu hình.'));
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingSettings(true);
    setError(null);
    setNotice(null);
    try {
      const cleanedTraining = (settings.aiTrainingDataset || [])
        .map((entry) => ({
          ...entry,
          topic: entry.topic.trim(),
          guidance: entry.guidance.trim(),
          keywords: entry.keywords.map((k) => k.trim()).filter(Boolean)
        }))
        .filter((entry) => entry.topic.length > 0 && entry.guidance.length > 0);

      const res = await mindCareApi.saveAdminSettings({
        pendingThreshold: settings.pendingThreshold,
        reminderCooldownMinutes: settings.reminderCooldownMinutes,
        maxReminderEmailsPerDay: settings.maxReminderEmailsPerDay,
        autoDispatchVoiceCalls: settings.autoDispatchVoiceCalls ?? true,
        aiEnabled: settings.aiEnabled,
        aiSystemGuidance: settings.aiSystemGuidance,
        aiTrainingDataset: cleanedTraining,
        attachmentsEnabled: settings.attachmentsEnabled,
        maxAttachmentSizeMb: settings.maxAttachmentSizeMb,
        sessionInactivityHours: settings.sessionInactivityHours,
        operatingHoursText: settings.operatingHoursText,
        afterHoursNotice: settings.afterHoursNotice,
        emergencyContacts: settings.emergencyContacts
      });
      setSettings(res.settings);
      setNotice(`Đã lưu cấu hình vận hành & dữ liệu huấn luyện AI (${PSYCHOLOGY_PORTAL_FULL_NAME}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu cấu hình.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveConsent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consent) return;
    setSavingConsent(true);
    setError(null);
    setNotice(null);
    try {
      const res = await mindCareApi.saveConsentVersion({
        version: consent.version,
        title: consent.title,
        summary: consent.summary,
        aiDataFlowNotice: consent.aiDataFlowNotice,
        retentionNotice: consent.retentionNotice,
        backupLimitationNotice: consent.backupLimitationNotice,
        emergencyExceptionNotice: consent.emergencyExceptionNotice
      });
      setConsent(res.consentVersion);
      setNotice(`Đã phát hành phiên bản điều khoản đồng ý ${res.consentVersion.version}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật điều khoản.');
    } finally {
      setSavingConsent(false);
    }
  };

  const handleManualReminderCheck = async () => {
    setCheckingReminder(true);
    setError(null);
    setNotice(null);
    try {
      const res = await mindCareApi.triggerReminderCheck();
      if (!res.triggered || !res.log) {
        setNotice('Số phiếu pending hiện chưa đạt ngưỡng cấu hình hoặc đang trong thời gian chờ chống trùng.');
      } else {
        setNotice(
          `Kiểm tra email nhắc: trạng thái "${res.log.status}" (${res.log.pendingCountAtTrigger} phiếu pending · ${res.log.detail}).`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể kiểm tra gửi email nhắc.');
    } finally {
      setCheckingReminder(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-bold tracking-wider text-[#0062ff] uppercase">
            Vận hành &amp; Bảo mật
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold text-[#1e293b] sm:text-3xl">
            Cấu hình hệ thống &amp; điều khoản đồng ý
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Thiết lập ngưỡng phiếu chờ (5–7 phiếu) gửi email ngẫu nhiên tối đa 2 chuyên viên, bật/tắt AI, khung giờ và phiên bản điều khoản.
          </p>
        </div>

        <button
          type="button"
          disabled={checkingReminder}
          onClick={() => void handleManualReminderCheck()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
        >
          <BellRing className="h-4 w-4 text-[#0062ff]" />
          <span>{checkingReminder ? 'Đang kiểm tra...' : 'Kiểm tra gửi email nhắc ngay'}</span>
        </button>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-4 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm text-teal-900">
          {notice}
        </div>
      )}

      {settings && (
        <form
          onSubmit={handleSaveSettings}
          className="mt-6 space-y-5 rounded-2xl border border-slate-200 bg-white p-6"
        >
          <h2 className="font-display text-lg font-semibold text-slate-900">
            1. Ngưỡng nhắc phiếu chờ & năng lực hệ thống
          </h2>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="cfg-threshold" className="block text-xs font-medium text-slate-700">
                Ngưỡng số phiếu pending gửi email (5–7)
              </label>
              <select
                id="cfg-threshold"
                value={settings.pendingThreshold}
                onChange={(e) =>
                  setSettings({ ...settings, pendingThreshold: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm"
              >
                <option value={5}>5 phiếu chờ</option>
                <option value={6}>6 phiếu chờ</option>
                <option value={7}>7 phiếu chờ</option>
              </select>
            </div>

            <div>
              <label htmlFor="cfg-cooldown" className="block text-xs font-medium text-slate-700">
                Thời gian nghỉ chống spam (phút)
              </label>
              <input
                id="cfg-cooldown"
                type="number"
                min={5}
                max={1440}
                value={settings.reminderCooldownMinutes}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    reminderCooldownMinutes: Number(e.target.value) || 120
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>

            <div>
              <label htmlFor="cfg-max-size" className="block text-xs font-medium text-slate-700">
                Dung lượng ảnh/video tối đa (MB)
              </label>
              <input
                id="cfg-max-size"
                type="number"
                min={1}
                max={25}
                value={settings.maxAttachmentSizeMb}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    maxAttachmentSizeMb: Number(e.target.value) || 10
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-2 text-sm text-slate-800">
              <input
                type="checkbox"
                checked={settings.aiEnabled}
                onChange={(e) => setSettings({ ...settings, aiEnabled: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>Bật hỗ trợ ban đầu qua AI (Gemini)</span>
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-800">
              <input
                type="checkbox"
                checked={settings.attachmentsEnabled}
                onChange={(e) =>
                  setSettings({ ...settings, attachmentsEnabled: e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>Cho phép gửi ảnh/video tạm thời trong phiên & phiếu</span>
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-800">
              <input
                type="checkbox"
                checked={settings.autoDispatchVoiceCalls ?? true}
                onChange={(e) =>
                  setSettings({ ...settings, autoDispatchVoiceCalls: e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>Tự động điều phối hàng đợi cuộc gọi thoại khi Admin bận</span>
            </label>
          </div>

          <div>
            <label htmlFor="cfg-hours" className="block text-xs font-medium text-slate-700">
              Khung giờ hỗ trợ trực tiếp hiển thị cho học sinh
            </label>
            <input
              id="cfg-hours"
              type="text"
              value={settings.operatingHoursText}
              onChange={(e) =>
                setSettings({ ...settings, operatingHoursText: e.target.value })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="cfg-after-hours" className="block text-xs font-medium text-slate-700">
              Thông báo ngoài giờ hành chính
            </label>
            <textarea
              id="cfg-after-hours"
              rows={2}
              value={settings.afterHoursNotice}
              onChange={(e) => setSettings({ ...settings, afterHoursNotice: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="cfg-ai-guide" className="block text-xs font-medium text-slate-700">
              Hướng dẫn an toàn hệ thống cho AI
            </label>
            <textarea
              id="cfg-ai-guide"
              rows={3}
              value={settings.aiSystemGuidance}
              onChange={(e) => setSettings({ ...settings, aiSystemGuidance: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="border-t border-slate-100 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-slate-900">
                  <BrainCircuit className="h-5 w-5 text-[#0062ff]" />
                  <span>2. Dữ liệu huấn luyện AI (Triage &amp; Điều phối)</span>
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Các tình huống mẫu, từ khóa nhận diện và hướng điều phối được nạp trực tiếp vào bộ hướng dẫn của AI khi đánh giá nhu cầu học sinh.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const newEntry: AITrainingEntry = {
                    id: `train-${Date.now()}`,
                    topic: '',
                    keywords: [],
                    guidance: '',
                    recommendedRoute: 'self_care'
                  };
                  setSettings({
                    ...settings,
                    aiTrainingDataset: [...(settings.aiTrainingDataset || []), newEntry]
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#0062ff]/30 bg-blue-50 px-3 py-1.5 text-xs font-bold text-[#0062ff] hover:bg-blue-100"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Thêm tình huống huấn luyện</span>
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {(settings.aiTrainingDataset || []).map((entry, idx) => (
                <div
                  key={entry.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-slate-500 tabular-nums">
                      Mẫu #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings({
                          ...settings,
                          aiTrainingDataset: (settings.aiTrainingDataset || []).filter(
                            (item) => item.id !== entry.id
                          )
                        })
                      }
                      aria-label={`Xóa tình huống ${entry.topic || idx + 1}`}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Xóa</span>
                    </button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Chủ đề tình huống
                      </label>
                      <input
                        type="text"
                        value={entry.topic}
                        onChange={(e) => {
                          const next = [...(settings.aiTrainingDataset || [])];
                          next[idx] = { ...entry, topic: e.target.value };
                          setSettings({ ...settings, aiTrainingDataset: next });
                        }}
                        placeholder="VD: Áp lực học tập & thi cử"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Hướng điều phối khuyến nghị
                      </label>
                      <select
                        value={entry.recommendedRoute}
                        onChange={(e) => {
                          const next = [...(settings.aiTrainingDataset || [])];
                          next[idx] = {
                            ...entry,
                            recommendedRoute: e.target.value as AITrainingEntry['recommendedRoute']
                          };
                          setSettings({ ...settings, aiTrainingDataset: next });
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="self_care">Tự chăm sóc &amp; lắng nghe AI</option>
                        <option value="specialist">Điều phối chuyên viên 1-1</option>
                        <option value="ticket">Hướng dẫn / tự động lập Phiếu hỗ trợ</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Từ khóa nhận diện (ngăn cách bởi dấu phẩy)
                    </label>
                    <input
                      type="text"
                      value={entry.keywords.join(', ')}
                      onChange={(e) => {
                        const next = [...(settings.aiTrainingDataset || [])];
                        next[idx] = {
                          ...entry,
                          keywords: e.target.value.split(',').map((k) => k.trim())
                        };
                        setSettings({ ...settings, aiTrainingDataset: next });
                      }}
                      placeholder="thi, điểm kém, mất ngủ, stress..."
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Kịch bản phản hồi &amp; hướng dẫn điều phối cho AI
                    </label>
                    <textarea
                      rows={2}
                      value={entry.guidance}
                      onChange={(e) => {
                        const next = [...(settings.aiTrainingDataset || [])];
                        next[idx] = { ...entry, guidance: e.target.value };
                        setSettings({ ...settings, aiTrainingDataset: next });
                      }}
                      placeholder="Mô tả cách AI đồng cảm, kỹ thuật gợi ý và điều kiện chuyển chuyên viên hoặc tạo phiếu..."
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="yts-btn-primary px-5 py-2.5 text-sm disabled:opacity-50"
          >
            {savingSettings ? 'Đang lưu cấu hình...' : 'Lưu cấu hình & dữ liệu huấn luyện AI'}
          </button>
        </form>
      )}

      {consent && (
        <form
          onSubmit={handleSaveConsent}
          className="mt-6 space-y-4 rounded-2xl border border-slate-200 bg-white p-6"
        >
          <h2 className="font-display text-lg font-semibold text-slate-900">
            3. Phiên bản điều khoản đồng ý xử lý dữ liệu
          </h2>
          <p className="text-xs text-slate-500">
            Khi đổi mã phiên bản (ví dụ 2026.2), học sinh sẽ được yêu cầu xác nhận lại trước khi tiếp tục dùng các tính năng tâm lý.
          </p>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="con-ver" className="block text-xs font-medium text-slate-700">
                Mã phiên bản
              </label>
              <input
                id="con-ver"
                type="text"
                value={consent.version}
                onChange={(e) => setConsent({ ...consent, version: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="con-title" className="block text-xs font-medium text-slate-700">
                Tiêu đề điều khoản
              </label>
              <input
                id="con-title"
                type="text"
                value={consent.title}
                onChange={(e) => setConsent({ ...consent, title: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="con-retention" className="block text-xs font-medium text-slate-700">
              Thông báo lưu trữ & xóa dữ liệu 9 bước
            </label>
            <textarea
              id="con-retention"
              rows={2}
              value={consent.retentionNotice}
              onChange={(e) => setConsent({ ...consent, retentionNotice: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={savingConsent}
            className="rounded-lg border border-slate-300 bg-white px-5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            {savingConsent ? 'Đang phát hành...' : 'Lưu phiên bản điều khoản'}
          </button>
        </form>
      )}
    </div>
  );
}

export function AdminSettingsPage() {
  return (
    <RoleGuard allowedRoles={['ADMIN']}>
      <AdminSettingsInner />
    </RoleGuard>
  );
}
