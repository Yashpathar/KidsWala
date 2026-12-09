import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { AuthService } from '../../../core/services/auth.service';
import { AlertService } from '../../../core/services/alert.service';
import { WhatsAppConfig, WhatsAppProvider, WhatsAppService } from '../../../core/services/whatsapp.service';
import { asArray } from '../../../core/models/api.models';

interface ProviderCardMeta {
  id: WhatsAppProvider;
  title: string;
  subtitle: string;
  guide: string;
  badge: string;
}

@Component({
  selector: 'app-whatsapp-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './whatsapp-settings.component.html',
  styleUrl: './whatsapp-settings.component.scss'
})
export class WhatsappSettingsComponent implements OnInit {
  private waService = inject(WhatsAppService);
  private api = inject(ApiService);
  private alert = inject(AlertService);
  auth = inject(AuthService);

  loading = true;
  saving = false;
  testing = false;

  companies: { companyID: number; companyName: string }[] = [];
  selectedCompanyId = 0;

  providers: ProviderCardMeta[] = [
    {
      id: 'MetaCloud',
      title: 'Meta Cloud API',
      subtitle: 'Official WhatsApp Business Platform (graph.facebook.com)',
      badge: 'Official Free Tier',
      guide: 'Create an App in Meta Developers -> WhatsApp -> API Setup. Copy your Phone Number ID and Permanent System User Access Token.'
    },
    {
      id: 'UltraMsg',
      title: 'UltraMsg Gateway',
      subtitle: 'Quick QR-linked WhatsApp HTTP API (api.ultramsg.com)',
      badge: 'Fast Setup',
      guide: 'Create an instance in ultramsg.com, scan QR with your store WhatsApp, then copy Instance ID (e.g. instance12345) and Token.'
    },
    {
      id: 'WATI',
      title: 'WATI API',
      subtitle: 'WhatsApp Team Inbox & Session File API',
      badge: 'Business SaaS',
      guide: 'Copy your WATI API Endpoint URL (e.g. https://live-server-xxxx.wati.io) and Bearer API Token from API Docs in WATI.'
    },
    {
      id: 'Twilio',
      title: 'Twilio WhatsApp',
      subtitle: 'Twilio Programmable Messaging API',
      badge: 'Enterprise',
      guide: 'Copy Account SID, Auth Token, and WhatsApp From Number (+14155238886). Requires a public HTTPS PublicBaseUrl for PDF MediaUrl.'
    }
  ];

  provider: WhatsAppProvider = 'MetaCloud';
  isEnabled = true;
  defaultCountryCode = '91';
  apiBaseUrl = '';
  phoneNumberId = '';
  instanceId = '';
  accessToken = '';
  fromNumber = '';
  publicBaseUrl = '';
  hasAccessToken = false;
  maskedToken = '';
  updatedDate?: string;

  testPhone = '';
  testMessage = 'Hello! This is a test message from Kids Fashion Rental WhatsApp API.';

  ngOnInit() {
    if (this.auth.isPlatformAdmin()) {
      this.api.get<any>('/company').subscribe(r => {
        if (r.success) {
          this.companies = asArray<any>(r.data).map(c => ({
            companyID: Number(c.companyID ?? c.CompanyID ?? 0),
            companyName: String(c.companyName ?? c.CompanyName ?? '')
          }));
        }
      });
    } else {
      this.selectedCompanyId = this.auth.currentUser()?.companyID || 0;
    }
    this.loadConfig();
  }

  onCompanyChange() {
    this.accessToken = '';
    this.loadConfig();
  }

  get activeProviderMeta(): ProviderCardMeta {
    return this.providers.find(p => p.id === this.provider) || this.providers[0];
  }

  loadConfig() {
    this.loading = true;
    this.waService.getConfig(this.selectedCompanyId || undefined).subscribe({
      next: r => {
        this.loading = false;
        if (r.success && r.data) {
          this.applyConfig(r.data);
        } else if (!r.success && r.message) {
          this.alert.toastError(r.message);
        }
      },
      error: () => {
        this.loading = false;
      }
    });
  }

  private applyConfig(cfg: WhatsAppConfig) {
    this.provider = (cfg.provider as WhatsAppProvider) || 'MetaCloud';
    this.isEnabled = cfg.isEnabled;
    this.defaultCountryCode = cfg.defaultCountryCode || '91';
    this.apiBaseUrl = cfg.apiBaseUrl || '';
    this.phoneNumberId = cfg.phoneNumberId || '';
    this.instanceId = cfg.instanceId || '';
    this.fromNumber = cfg.fromNumber || '';
    this.publicBaseUrl = cfg.publicBaseUrl || '';
    this.hasAccessToken = cfg.hasAccessToken;
    this.maskedToken = cfg.maskedToken || '';
    this.updatedDate = cfg.updatedDate;
    this.accessToken = '';
  }

  saveConfig() {
    this.saving = true;
    this.waService
      .saveConfig({
        companyID: this.selectedCompanyId,
        provider: this.provider,
        isEnabled: this.isEnabled,
        defaultCountryCode: this.defaultCountryCode,
        apiBaseUrl: this.apiBaseUrl,
        phoneNumberId: this.phoneNumberId,
        instanceId: this.instanceId,
        accessToken: this.accessToken.trim() || undefined,
        fromNumber: this.fromNumber,
        publicBaseUrl: this.publicBaseUrl
      })
      .subscribe({
        next: r => {
          this.saving = false;
          if (r.success && r.data) {
            this.applyConfig(r.data);
            this.alert.toastSuccess('WhatsApp API settings saved!');
          } else {
            this.alert.toastError(r.message || 'Could not save WhatsApp configuration.');
          }
        },
        error: () => {
          this.saving = false;
          this.alert.toastError('Failed to save WhatsApp configuration.');
        }
      });
  }

  sendTest() {
    const clean = (this.testPhone || '').replace(/\D/g, '');
    if (clean.length < 10) {
      this.alert.toastWarning('Enter a valid 10-digit WhatsApp mobile number to test.');
      return;
    }
    this.testing = true;
    this.waService
      .sendTest({
        companyID: this.selectedCompanyId || undefined,
        phone: this.testPhone,
        message: this.testMessage
      })
      .subscribe({
        next: r => {
          this.testing = false;
          if (r.success) {
            this.alert.toastSuccess(r.message || 'Test message sent via WhatsApp API!');
          } else {
            this.alert.error('WhatsApp Test Failed', r.message || 'Check your gateway credentials.');
          }
        },
        error: () => {
          this.testing = false;
          this.alert.toastError('Network error while testing WhatsApp API.');
        }
      });
  }
}
