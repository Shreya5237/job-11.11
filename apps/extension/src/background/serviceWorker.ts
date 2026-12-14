import { ExtensionBackendClient } from '../services/ExtensionBackendClient';
import type { ExtensionMessage } from '../types/messages';

const client = new ExtensionBackendClient();

chrome.runtime.onInstalled.addListener(() => {
  console.info('[Sambo Extension] Manifest V3 service worker initialized.');
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  (async () => {
    switch (message.type) {
      case 'GET_STATE': {
        sendResponse(await client.getState());
        break;
      }
      case 'CONNECT_ACCOUNT': {
        const next = await client.saveState({
          connected: true,
          userToken: message.token,
          connectionStatus: 'Connected',
          lastSyncAt: new Date().toISOString(),
          ...(message.webAppUrl ? { webAppUrl: message.webAppUrl } : {}),
        });
        sendResponse(next);
        break;
      }
      case 'DISCONNECT_ACCOUNT': {
        const next = await client.saveState({
          connected: false,
          userToken: null,
          connectionStatus: 'Disconnected',
        });
        sendResponse(next);
        break;
      }
      case 'SET_SAMBO_STATUS': {
        const next = await client.saveState({ samboStatus: message.status });
        sendResponse(next);
        break;
      }
      case 'CHECK_LINKEDIN_SESSION': {
        const current = await client.getState();
        if (current.connected) {
          const next = await client.saveState({
            connectionStatus: message.available ? 'LinkedIn Session Available' : 'Needs Attention',
          });
          sendResponse(next);
        } else {
          sendResponse(current);
        }
        break;
      }
      case 'START_JOB_DISCOVERY': {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        const activeTab = tabs[0];
        if (!activeTab?.id || !activeTab.url?.includes('linkedin.com/jobs')) {
          sendResponse({
            ok: false,
            error: 'Open a supported LinkedIn Jobs page in your active tab first.',
          });
          return;
        }
        chrome.tabs.sendMessage(activeTab.id, { type: 'EXTRACT_VISIBLE_JOB' }, (res) => {
          sendResponse(res ?? { ok: false, error: 'No readable job details found on page.' });
        });
        break;
      }
      case 'LINKEDIN_JOB_EXTRACTED': {
        const updated = await client.syncDiscoveredJob(message.job, true);
        sendResponse({ ok: true, state: updated });
        break;
      }
    }
  })();

  return true;
});
