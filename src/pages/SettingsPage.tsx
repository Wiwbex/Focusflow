import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { useApp } from '../store/AppStore';
import { useUI } from '../components/UIProvider';
import { downloadFile } from '../lib/download';
import { normalizeData } from '../lib/storage';
import { notificationPermission, requestNotificationPermission } from '../lib/notify';
import { clearChimeFile, importChimeFile, playEndChime } from '../lib/chime';
import { todayKey } from '../lib/date';
import { NumberSetting, PageTitle, Segmented, SettingsCard, Toggle } from '../components/ui';
import type { ThemeMode } from '../types';

export function SettingsPage() {
  const { data, setSettings, replaceData, clearAll } = useApp();
  const { toast, confirm } = useUI();
  const { settings } = data;
  const restoreInput = useRef<HTMLInputElement>(null);
  const chimeInput = useRef<HTMLInputElement>(null);
  const [permission, setPermission] = useState(notificationPermission());

  const pickChime = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const result = await importChimeFile(file);
    if (!result.ok) {
      toast(result.message ?? '音频导入失败。');
      return;
    }
    setSettings({ chime: 'custom', chimeName: file.name.slice(0, 80) });
    toast(`提示音已切换为「${file.name}」。`);
    playEndChime({ volume: settings.volume, chime: 'custom' });
  };

  const resetChime = async () => {
    await clearChimeFile();
    setSettings({ chime: 'builtin', chimeName: '' });
    toast('已恢复内置提示音。');
  };

  const exportJson = () => {
    downloadFile(
      `focusflow-backup-${todayKey()}.json`,
      JSON.stringify(data, null, 2),
      'application/json;charset=utf-8',
    );
    toast('JSON 备份已导出。');
  };

  const restoreJson = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const raw: unknown = JSON.parse(await file.text());
      const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
      if (!record || !Array.isArray(record.tasks) || typeof record.settings !== 'object') {
        toast('这不是有效的 FocusFlow 备份文件。');
        return;
      }
      const next = normalizeData(raw);
      if (!next) {
        toast('备份内容无法解析。');
        return;
      }
      const ok = await confirm({
        title: '恢复备份',
        message: '恢复会替换当前设备上的所有任务、日程、专注记录和设置。确定继续吗？',
        confirmText: '恢复备份',
        danger: true,
      });
      if (!ok) return;
      replaceData(next);
      toast('备份已恢复。');
    } catch {
      toast('备份文件读取失败。');
    }
  };

  const toggleNotifications = async (enabled: boolean) => {
    if (!enabled) {
      setSettings({ notifications: false });
      return;
    }
    const state = await requestNotificationPermission();
    setPermission(state);
    if (state === 'granted') {
      setSettings({ notifications: true });
      toast('桌面通知已开启。');
    } else if (state === 'unsupported') {
      toast('当前浏览器不支持桌面通知。');
    } else {
      toast('未获得通知权限，可在浏览器地址栏中重新允许。');
    }
  };

  const resetAll = async () => {
    const ok = await confirm({
      title: '清除所有数据',
      message:
        '这会删除此设备上的全部任务、日程、专注记录与设置，无法撤销。建议先导出一份 JSON 备份。确定继续吗？',
      confirmText: '清除所有数据',
      danger: true,
    });
    if (!ok) return;
    clearAll();
    toast('所有本地数据已清除。');
  };

  return (
    <div className="content">
      <PageTitle eyebrow="MAKE IT YOURS" title="设置" desc="按自己的节奏，调整 FocusFlow。" />

      <div className="settings-layout">
        <div>
          <SettingsCard title="专注节奏" desc="设置每个阶段的持续时间与每日目标">
            <NumberSetting
              label="专注时长"
              value={settings.focus}
              min={1}
              max={180}
              suffix=" 分"
              onChange={(value) => setSettings({ focus: value })}
            />
            <NumberSetting
              label="短休息"
              value={settings.short}
              min={1}
              max={60}
              suffix=" 分"
              onChange={(value) => setSettings({ short: value })}
            />
            <NumberSetting
              label="长休息"
              value={settings.long}
              min={1}
              max={120}
              suffix=" 分"
              onChange={(value) => setSettings({ long: value })}
            />
            <NumberSetting
              label="长休息频率"
              detail="完成多少个番茄后进入长休息"
              value={settings.longBreakEvery}
              min={2}
              max={8}
              suffix=" 个"
              onChange={(value) => setSettings({ longBreakEvery: value })}
            />
            <NumberSetting
              label="每日目标"
              detail="用于首页与统计页的目标进度"
              value={settings.dailyGoal}
              min={1}
              max={20}
              suffix=" 个"
              onChange={(value) => setSettings({ dailyGoal: value })}
            />
          </SettingsCard>

          <SettingsCard title="提醒与声音" desc="阶段结束时用声音和系统通知提醒你">
            <Toggle
              label="阶段结束提示音"
              detail="阶段结束时播放，可用内置合成音或导入本地音频"
              checked={settings.sound}
              onChange={(value) => setSettings({ sound: value })}
            />
            <div className="setting-row">
              <div>
                <b>提示音源</b>
                <small className="chime-name">
                  {settings.chime === 'custom' && settings.chimeName ? settings.chimeName : '内置合成音'}
                </small>
              </div>
              <div className="chime-actions">
                <button type="button" className="btn soft" onClick={() => chimeInput.current?.click()}>
                  选择音频
                </button>
                {settings.chime === 'custom' && (
                  <button type="button" className="text-btn" onClick={() => void resetChime()}>
                    恢复内置
                  </button>
                )}
                <input
                  ref={chimeInput}
                  className="file"
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac"
                  onChange={(event) => void pickChime(event)}
                />
              </div>
            </div>
            <div className="setting-row">
              <div>
                <b>提示音音量</b>
                <small>{Math.round(settings.volume * 100)}%</small>
              </div>
              <div className="range-wrap">
                <input
                  className="range"
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(settings.volume * 100)}
                  aria-label="提示音音量"
                  onChange={(event) => setSettings({ volume: Number(event.target.value) / 100 })}
                />
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => playEndChime(settings)}
                  disabled={settings.volume === 0}
                >
                  试听
                </button>
              </div>
            </div>
            <Toggle
              label="桌面通知"
              detail={
                permission === 'unsupported'
                  ? '当前浏览器不支持'
                  : permission === 'denied'
                    ? '已被浏览器阻止，请在站点设置中允许'
                    : permission === 'granted'
                      ? '已获得浏览器授权'
                      : '首次开启时会请求授权'
              }
              checked={settings.notifications}
              onChange={(value) => void toggleNotifications(value)}
            />
          </SettingsCard>
        </div>

        <div>
          <SettingsCard title="外观" desc="深色模式适合夜间专注">
            <Segmented<ThemeMode>
              label="主题"
              value={settings.theme}
              options={[
                { value: 'light', label: '浅色' },
                { value: 'dark', label: '深色' },
                { value: 'system', label: '跟随系统' },
              ]}
              onChange={(value) => setSettings({ theme: value })}
            />
          </SettingsCard>

          <SettingsCard title="数据管理" desc="核心数据存储在 IndexedDB，localStorage 仅保存轻量设置">
            <div className="data-buttons">
              <button className="btn soft wide" onClick={exportJson}>
                ↓　导出 JSON 备份
              </button>
              <button className="btn soft wide" onClick={() => restoreInput.current?.click()}>
                ↑　从备份恢复
              </button>
              <input
                ref={restoreInput}
                className="file"
                type="file"
                accept=".json,application/json"
                onChange={(event) => void restoreJson(event)}
              />
            </div>
            <p className="privacy">◈ 无账号、无云端上传。只有浏览器无法使用 IndexedDB 时，才会退回到 localStorage 保存完整数据；请定期导出备份。</p>
          </SettingsCard>

          <SettingsCard title="隐私与系统集成" desc="关于 Windows 任务栏日历">
            <p className="privacy block">
              网页应用无法可靠、免权限地读写 Windows 11 右下角任务栏日历。FocusFlow
              因此不承诺实时双向同步，也不尝试修改系统注册表或安装后台服务。若需跨设备查看，可在日历页导出 ICS
              后手动导入系统日历。
            </p>
            <div className="danger-zone">
              <div>
                <b>清除所有数据</b>
                <small>删除此设备上的全部本地数据</small>
              </div>
              <button className="btn danger-outline" onClick={() => void resetAll()}>
                清除数据
              </button>
            </div>
          </SettingsCard>

          <p className="version">
            FocusFlow <span>版本 1.0 · 为专注而造 · 完全离线可用</span>
          </p>
        </div>
      </div>
    </div>
  );
}
