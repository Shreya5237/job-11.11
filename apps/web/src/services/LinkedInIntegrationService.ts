import type {
  ExtensionConnection,
  ExtensionConnectionState,
  IExtensionRepository,
  UUID,
} from '@jobs1111/shared-types';
import type { NotificationService } from './NotificationService.js';

export class LinkedInIntegrationService {
  constructor(
    private readonly extensionRepo: IExtensionRepository,
    private readonly notificationService: NotificationService,
  ) {}

  public async getConnection(userId: UUID): Promise<ExtensionConnection | null> {
    return this.extensionRepo.getConnection(userId);
  }

  public async updateConnectionState(input: {
    userId: UUID;
    extensionVersion: string;
    connectionState: ExtensionConnectionState;
    linkedinSessionDetected: boolean;
  }): Promise<ExtensionConnection> {
    const saved = await this.extensionRepo.upsertConnection({
      userId: input.userId,
      extensionVersion: input.extensionVersion,
      connectionState: input.connectionState,
      linkedinSessionDetected: input.linkedinSessionDetected,
      lastSyncAt: new Date().toISOString(),
    });

    if (input.connectionState === 'Disconnected') {
      await this.notificationService.send({
        userId: input.userId,
        type: 'extension_disconnected',
        title: 'Sambo Chrome Extension Disconnected',
        message: 'Reconnect the Sambo Chrome extension to continue syncing LinkedIn jobs.',
        actionUrl: '/settings',
      });
    } else if (!input.linkedinSessionDetected && input.connectionState === 'Needs Attention') {
      await this.notificationService.send({
        userId: input.userId,
        type: 'linkedin_session_unavailable',
        title: 'LinkedIn Session Unavailable',
        message: 'Please sign in to LinkedIn in your Chrome browser so Sambo can inspect permitted job pages.',
        actionUrl: '/settings',
      });
    }

    return saved;
  }

  public async disconnect(userId: UUID): Promise<ExtensionConnection> {
    return this.updateConnectionState({
      userId,
      extensionVersion: '1.0.0',
      connectionState: 'Disconnected',
      linkedinSessionDetected: false,
    });
  }
}
