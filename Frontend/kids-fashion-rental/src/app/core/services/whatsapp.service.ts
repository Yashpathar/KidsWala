import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiResult } from '../models/api.models';
import { ApiService } from './api.service';

export type WhatsAppProvider = 'MetaCloud' | 'UltraMsg' | 'WATI' | 'Twilio';

export interface WhatsAppStatus {
  isConfigured: boolean;
  isEnabled: boolean;
  provider: WhatsAppProvider | string;
}

export interface WhatsAppConfig {
  configID: number;
  companyID: number;
  provider: WhatsAppProvider;
  isEnabled: boolean;
  defaultCountryCode: string;
  apiBaseUrl: string;
  phoneNumberId: string;
  instanceId: string;
  fromNumber: string;
  publicBaseUrl: string;
  hasAccessToken: boolean;
  maskedToken: string;
  updatedDate?: string;
}

export interface SaveWhatsAppConfigPayload {
  companyID?: number;
  provider: WhatsAppProvider;
  isEnabled: boolean;
  defaultCountryCode: string;
  apiBaseUrl?: string;
  phoneNumberId?: string;
  instanceId?: string;
  accessToken?: string;
  fromNumber?: string;
  publicBaseUrl?: string;
}

@Injectable({ providedIn: 'root' })
export class WhatsAppService {
  constructor(private api: ApiService) {}

  getStatus(companyId?: number): Observable<ApiResult<WhatsAppStatus>> {
    return this.api.get<WhatsAppStatus>('/whatsapp/status', companyId ? { companyId } : undefined);
  }

  getConfig(companyId?: number): Observable<ApiResult<WhatsAppConfig>> {
    return this.api.get<WhatsAppConfig>('/whatsapp/config', companyId ? { companyId } : undefined);
  }

  saveConfig(payload: SaveWhatsAppConfigPayload): Observable<ApiResult<WhatsAppConfig>> {
    return this.api.post<WhatsAppConfig>('/whatsapp/config', payload);
  }

  sendTest(payload: { companyID?: number; phone: string; message?: string }): Observable<ApiResult<unknown>> {
    return this.api.post<unknown>('/whatsapp/test', payload);
  }

  sendInvoicePdf(params: {
    bookingId?: number;
    companyId?: number;
    phone: string;
    caption: string;
    fileName: string;
    pdfBlob: Blob;
  }): Observable<ApiResult<unknown>> {
    const fd = new FormData();
    if (params.bookingId) fd.append('bookingId', String(params.bookingId));
    if (params.companyId) fd.append('companyId', String(params.companyId));
    fd.append('phone', params.phone);
    fd.append('caption', params.caption);
    fd.append('fileName', params.fileName);
    fd.append('pdfFile', params.pdfBlob, params.fileName);
    return this.api.postForm<unknown>('/whatsapp/send-invoice-pdf', fd);
  }
}
