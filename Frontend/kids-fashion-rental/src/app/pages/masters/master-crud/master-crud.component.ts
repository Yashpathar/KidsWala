import { Component, HostListener, OnInit, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/services/api.service';
import { MastersService } from '../../../core/services/masters.service';
import { AuthService } from '../../../core/services/auth.service';
import { AlertService } from '../../../core/services/alert.service';
import { asArray, normalizeRows, pickId } from '../../../core/models/api.models';

export interface MasterFieldConfig {
  key: string;
  label: string;
  type?: string;
  required?: boolean;
  options?: { value: string; label: string }[];
}

export interface MasterConfig {
  type: string;
  title: string;
  idField: string;
  columns: { key: string; label: string }[];
  fields: MasterFieldConfig[];
}

@Component({
  selector: 'app-master-crud',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './master-crud.component.html',
  styleUrl: './master-crud.component.scss'
})
export class MasterCrudComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private api = inject(ApiService);
  private masters = inject(MastersService);
  private alert = inject(AlertService);
  auth = inject(AuthService);

  config!: MasterConfig;
  rows: any[] = [];
  companies: any[] = [];
  filterCompanyId: number | null = null;
  search = '';
  showModal = false;
  viewMode = false;
  modalTitle = '';
  form: Record<string, unknown> = {};
  message = '';
  messageType: 'success' | 'error' = 'success';
  loading = false;
  saving = false;

  ngOnInit() {
    if (this.auth.isPlatformAdmin()) {
      this.loadCompanies();
    }
    this.route.data.subscribe(data => {
      const cfg = data['config'] as MasterConfig;
      if (!cfg?.type) {
        this.showMsg('Master configuration not found for this route', 'error');
        return;
      }
      this.config = cfg;
      this.search = '';
      this.showModal = false;
      this.message = '';
      this.load();
    });
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.showModal && !this.saving) {
      this.closeModal();
    }
  }

  private loadCompanies() {
    this.api.get<any>('/company').subscribe(res => {
      if (res.success) {
        this.companies = normalizeRows(res.data);
      }
    });
  }

  get showCompanyPicker(): boolean {
    return this.auth.isPlatformAdmin() && this.config?.type !== 'role' && this.companies.length > 0;
  }

  get filteredRows() {
    const q = this.search.toLowerCase().trim();
    let list = this.rows;
    if (q) {
      list = list.filter(r =>
        this.config.columns.some(c => String(r[c.key] ?? '').toLowerCase().includes(q))
      );
    }

    if (this.config?.type === 'size') {
      return [...list].sort((a, b) => {
        const orderA = Number(a['sortOrder'] ?? 0);
        const orderB = Number(b['sortOrder'] ?? 0);
        if (orderA !== 0 || orderB !== 0) {
          if (orderA !== orderB) return orderA - orderB;
        }
        const sA = String(a['sizeName'] ?? a['size'] ?? '');
        const sB = String(b['sizeName'] ?? b['size'] ?? '');
        const numA = parseFloat(sA);
        const numB = parseFloat(sB);
        if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
        return sA.localeCompare(sB, undefined, { numeric: true, sensitivity: 'base' });
      });
    }

    return list;
  }

  get primaryLabelKey(): string {
    return this.config?.columns?.[1]?.key || this.config?.columns?.[0]?.key || '';
  }

  private showMsg(text: string, type: 'success' | 'error') {
    this.message = text;
    this.messageType = type;
    if (type === 'success') {
      this.alert.toastSuccess(text);
      setTimeout(() => { if (this.message === text) this.message = ''; }, 4000);
    } else {
      this.alert.toastError(text);
    }
  }

  load() {
    if (!this.config?.type) return;
    this.loading = true;
    const companyId = this.auth.isPlatformAdmin()
      ? (this.filterCompanyId || undefined)
      : this.auth.currentUser()?.companyID;

    this.masters.list(this.config.type, companyId).subscribe({
      next: res => {
        this.loading = false;
        if (res.success) {
          this.rows = normalizeRows(asArray<any>(res.data));
        } else {
          this.rows = [];
          this.showMsg(res.message || 'Failed to load data', 'error');
        }
      },
      error: () => {
        this.loading = false;
        this.rows = [];
        this.showMsg('Failed to load data', 'error');
      }
    });
  }

  openAdd() {
    this.viewMode = false;
    this.modalTitle = `Add ${this.config.title}`;
    const defaultCompanyId = this.auth.currentUser()?.companyID
      || this.filterCompanyId
      || this.companies[0]?.['companyID']
      || 1;

    this.form = {
      companyID: Number(defaultCompanyId),
      isActive: true,
      sortOrder: 0
    };
    this.form[this.config.idField] = 0;

    this.config.fields.forEach(f => {
      if (f.type === 'checkbox') {
        this.form[f.key] = true;
      } else if (f.type === 'number') {
        this.form[f.key] = 0;
      } else if (f.type === 'color') {
        this.form[f.key] = '#161e34';
      } else if (f.type === 'select' && f.options?.length) {
        this.form[f.key] = f.options[0].value;
      } else if (!(f.key in this.form)) {
        this.form[f.key] = '';
      }
    });
    this.showModal = true;
  }

  openEdit(row: any, view = false) {
    this.viewMode = view;
    this.modalTitle = view ? `View ${this.config.title}` : `Edit ${this.config.title}`;
    const id = pickId(row, this.config.idField, this.capitalize(this.config.idField));
    this.form = {
      ...row,
      companyID: Number(row['companyID'] ?? this.auth.currentUser()?.companyID ?? this.companies[0]?.['companyID'] ?? 1),
      isActive: row['isActive'] === true || row['isActive'] === 1,
      [this.config.idField]: id
    };
    if (this.config.type === 'color' && !this.form['colorCode']) {
      this.form['colorCode'] = '#161e34';
    }
    this.showModal = true;
  }

  private capitalize(s: string) {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  private preparePayload(): Record<string, unknown> {
    const companyID = this.showCompanyPicker
      ? Number(this.form['companyID'] || this.companies[0]?.['companyID'] || 1)
      : Number(this.auth.currentUser()?.companyID || this.form['companyID'] || 1);

    const payload: Record<string, unknown> = { companyID };
    this.config.fields.forEach(f => {
      let val = this.form[f.key];
      if (f.type === 'checkbox') val = val === true || val === 'true' || val === 1;
      else if (f.type === 'number') val = val === '' || val === null || val === undefined ? 0 : Number(val);
      else if (typeof val === 'string') val = val.trim();
      payload[f.key] = val;
    });
    payload[this.config.idField] = Number(this.form[this.config.idField] || 0);
    return payload;
  }

  private validate(): string | null {
    for (const f of this.config.fields) {
      if (!f.required) continue;
      const v = this.form[f.key];
      if (v === null || v === undefined || String(v).trim() === '') {
        return `${f.label.replace('*', '').trim()} is required`;
      }
    }
    return null;
  }

  save() {
    const err = this.validate();
    if (err) {
      this.showMsg(err, 'error');
      return;
    }
    const payload = this.preparePayload();
    const id = Number(payload[this.config.idField] || 0);
    const isUpdate = id > 0;

    this.saving = true;
    const req = isUpdate
      ? this.masters.update(this.config.type, payload)
      : this.masters.create(this.config.type, payload);

    req.subscribe({
      next: res => {
        this.saving = false;
        if (res.success) {
          this.showMsg(res.message || (isUpdate ? 'Updated successfully' : 'Saved successfully'), 'success');
          this.showModal = false;
          this.load();
        } else {
          this.showMsg(res.message || 'Save failed', 'error');
        }
      },
      error: () => {
        this.saving = false;
        this.showMsg('Save request failed', 'error');
      }
    });
  }

  async confirmDelete(row: any) {
    const id = pickId(row, this.config.idField, this.capitalize(this.config.idField));
    if (!id) {
      this.showMsg('Invalid record id', 'error');
      return;
    }
    const label = row['name'] || row['categoryName'] || row['sizeName'] || row['colorName'] || row['roleName'] || 'this record';
    const confirmed = await this.alert.confirmDelete(
      `Delete '${label}'?`,
      `Are you sure you want to delete this ${this.config.title || 'record'}? This action cannot be undone.`
    );
    if (!confirmed) return;

    this.loading = true;
    this.masters.delete(this.config.type, id).subscribe({
      next: res => {
        this.loading = false;
        if (res.success) {
          this.alert.toastSuccess(res.message || 'Deleted successfully');
          this.load();
        } else {
          const msg = res.message || 'Delete failed: Record is currently in use or dependent data exists.';
          this.alert.error('Cannot Delete Record', msg);
        }
      },
      error: () => {
        this.loading = false;
        this.alert.error('Delete Failed', 'An unexpected error occurred while attempting to delete.');
      }
    });
  }

  closeModal() {
    if (!this.saving) this.showModal = false;
  }

  companyName(companyId?: number): string {
    if (!companyId || !this.companies.length) return '';
    const c = this.companies.find(x => Number(x['companyID']) === Number(companyId));
    return c ? String(c['companyName'] || '') : '';
  }

  trackRow(_index: number, row: unknown) {
    return pickId(row, this.config.idField, this.capitalize(this.config.idField)) || _index;
  }
}
