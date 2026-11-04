import { Injectable, LoggerService } from '@nestjs/common';
import { getCorrelationId } from './correlation-context.js';
import { redactSensitive } from './redaction.util.js';

export interface StructuredLogEntry {
  timestamp: string;
  level: string;
  context?: string;
  correlationId?: string;
  message: string;
  data?: any;
}

/**
 * Structured JSON Logger for ReForge
 * Outputs newline-delimited JSON logs with timestamps, levels, contexts,
 * automatic correlation IDs, and automated PII/credential redaction.
 */
@Injectable()
export class StructuredLogger implements LoggerService {
  private static logHistory: StructuredLogEntry[] = [];
  private static maxHistory = 1000;
  private static silentConsole = false;

  /**
   * Returns recent log entries captured by the logger (useful for tests and metrics inspection).
   */
  static getHistory(): StructuredLogEntry[] {
    return [...StructuredLogger.logHistory];
  }

  /**
   * Clears in-memory log history.
   */
  static clearHistory(): void {
    StructuredLogger.logHistory = [];
  }

  /**
   * Toggles writing to process stdout/stderr (e.g. during quiet test execution).
   */
  static setSilentConsole(silent: boolean): void {
    StructuredLogger.silentConsole = silent;
  }

  log(message: any, ...optionalParams: any[]) {
    this.writeEntry('info', message, optionalParams);
  }

  error(message: any, ...optionalParams: any[]) {
    this.writeEntry('error', message, optionalParams);
  }

  warn(message: any, ...optionalParams: any[]) {
    this.writeEntry('warn', message, optionalParams);
  }

  debug?(message: any, ...optionalParams: any[]) {
    this.writeEntry('debug', message, optionalParams);
  }

  verbose?(message: any, ...optionalParams: any[]) {
    this.writeEntry('verbose', message, optionalParams);
  }

  private writeEntry(level: string, rawMessage: any, optionalParams: any[]) {
    let context: string | undefined;
    let data: any = undefined;

    if (optionalParams.length > 0) {
      const last = optionalParams[optionalParams.length - 1];
      if (typeof last === 'string') {
        context = last;
      }
      if (optionalParams.length > 1 || (optionalParams.length === 1 && typeof last !== 'string')) {
        data = optionalParams.length === 1 ? optionalParams[0] : optionalParams.slice(0, -1);
      }
    }

    const messageStr = typeof rawMessage === 'string' ? rawMessage : JSON.stringify(rawMessage);
    const scrubbedMessage = redactSensitive(messageStr);
    const scrubbedData = data !== undefined ? redactSensitive(data) : undefined;

    const correlationId = getCorrelationId();

    const entry: StructuredLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      context,
      correlationId,
      message: scrubbedMessage,
      ...(scrubbedData !== undefined ? { data: scrubbedData } : {})
    };

    StructuredLogger.logHistory.push(entry);
    if (StructuredLogger.logHistory.length > StructuredLogger.maxHistory) {
      StructuredLogger.logHistory.shift();
    }

    if (!StructuredLogger.silentConsole) {
      const jsonString = JSON.stringify(entry);
      if (level === 'error') {
        process.stderr.write(jsonString + '\n');
      } else {
        process.stdout.write(jsonString + '\n');
      }
    }
  }
}
