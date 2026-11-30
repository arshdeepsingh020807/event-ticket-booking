import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import type { Logger } from '../utils/logger.js';

export interface Notifier {
  readonly kind: 'sns' | 'log';
  publish(subject: string, message: string): Promise<string>;
}

export class SnsNotifier implements Notifier {
  readonly kind = 'sns';
  private readonly client: SNSClient;

  constructor(
    region: string,
    private readonly topicArn: string,
  ) {
    this.client = new SNSClient({ region, maxAttempts: 2 });
  }

  async publish(subject: string, message: string): Promise<string> {
    const out = await this.client.send(
      new PublishCommand({ TopicArn: this.topicArn, Subject: subject.slice(0, 100), Message: message }),
    );
    return out.MessageId ?? 'unknown';
  }
}

/** Used locally when no SNS topic is configured; it is labelled "log" everywhere so nobody mistakes it for delivery. */
export class LogNotifier implements Notifier {
  readonly kind = 'log';
  private count = 0;

  constructor(private readonly logger: Logger) {}

  publish(subject: string, message: string): Promise<string> {
    this.logger.info({ subject, message }, 'notification (local log only, not sent)');
    return Promise.resolve(`local-${String(++this.count)}`);
  }
}
