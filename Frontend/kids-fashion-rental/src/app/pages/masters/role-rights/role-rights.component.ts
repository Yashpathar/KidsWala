import { Component, HostListener, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { AlertService } from '../../../core/services/alert.service';
import { APP_MENUS } from '../../../core/config/menu-keys';
import { asArray, normalizeRow, normalizeRows, pickField, pickId } from '../../../core/models/api.models';

export interface MenuRight {
  menuKey: string;
  isView: boolean;
  isCreate: boolean;
  isUpdate: boolean;
  isDelete: boolean;
}

@Component({
  selector: 'app-role-rights',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './role-rights.component.html',
  styleUrl: './role-rights.component.scss'
})
export class RoleRightsComponent implements OnInit {
  private api = inject(ApiService);
  private alert = inject(AlertService);

  activeTab: 'rights' | 'roles' = 'rights';
  roles: any[] = [];
  selectedRoleId = 1;
  menus = APP_MENUS.map(m => ({ key: m.key, label: m.label }));
  rights: Record<string, MenuRight> = this.buildEmptyRights();
  loading = false;
  saving = false;
  message = '';

  showRoleModal = false;
  editingRoleId = 0;
  roleName = '';
  roleDesc = '';
  roleDataScope = 'CompanyAll';
  roleIsActive = true;
  savingRole = false;

  readonly dataScopeOptions = [
    { value: 'CompanyAll', label: 'CompanyAll (All Branches in Company)' },
    { value: 'BranchAll', label: 'BranchAll (Assigned Branch All Bookings)' },
    { value: 'BranchOwnOnly', label: 'BranchOwnOnly (Own Entries Only)' },
    { value: 'Platform', label: 'Platform (Super Admin All Companies)' }
  ];

  private buildEmptyRights(): Record<string, MenuRight> {
    const map: Record<string, MenuRight> = {};
    for (const m of APP_MENUS) {
      map[m.key] = { menuKey: m.key, isView: false, isCreate: false, isUpdate: false, isDelete: false };
    }
    return map;
  }

  ngOnInit() {
    this.loadRoles();
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.showRoleModal && !this.savingRole) {
      this.closeRoleModal();
    }
  }

  loadRoles(selectLast = false) {
    this.api.get<any>('/master/roles').subscribe(r => {
      if (r.success) {
        this.roles = normalizeRows(asArray(r.data));
        if (this.roles.length) {
          if (selectLast) {
            const last = this.roles[this.roles.length - 1];
            this.selectedRoleId = pickId(last, 'roleID', 'RoleID');
          } else if (!this.roles.some(x => pickId(x, 'roleID', 'RoleID') === this.selectedRoleId)) {
            this.selectedRoleId = pickId(this.roles[0], 'roleID', 'RoleID');
          }
          this.loadRights();
        }
      }
    });
  }

  loadRights() {
    this.loading = true;
    this.message = '';
    this.api.get<any>(`/master/role-rights/${this.selectedRoleId}`).subscribe({
      next: r => {
        this.loading = false;
        const fresh = this.buildEmptyRights();
        if (r.success) {
          for (const rowData of asArray<any>(r.data)) {
            const row = normalizeRow(rowData);
            const key = String(pickField(row, 'menuKey', 'MenuKey') ?? '').trim();
            if (!key) continue;

            const canAccess = !!pickField(row, 'canAccess', 'CanAccess');
            const isView = !!pickField(row, 'isView', 'IsView');
            const isCreate = !!pickField(row, 'isCreate', 'IsCreate');
            const isUpdate = !!pickField(row, 'isUpdate', 'IsUpdate');
            const isDelete = !!pickField(row, 'isDelete', 'IsDelete');
            const fallbackView = !isView && !isCreate && !isUpdate && !isDelete ? canAccess : isView;

            fresh[key] = {
              menuKey: key,
              isView: fallbackView,
              isCreate,
              isUpdate,
              isDelete
            };
          }
        } else if (r.message) {
          this.alert.toastError(r.message);
        }
        this.rights = fresh;
      },
      error: () => {
        this.loading = false;
        this.rights = this.buildEmptyRights();
        this.alert.toastError('Failed to load role rights');
      }
    });
  }

  toggleRow(menuKey: string, on: boolean) {
    const r = this.rights[menuKey];
    if (!r) return;
    r.isView = r.isCreate = r.isUpdate = r.isDelete = on;
  }

  rowAllOn(menuKey: string): boolean {
    const r = this.rights[menuKey];
    return !!(r?.isView && r?.isCreate && r?.isUpdate && r?.isDelete);
  }

  get allSelected(): boolean {
    return this.menus.every(m => this.rowAllOn(m.key));
  }

  get selectedRole(): any {
    return this.roles.find(r => pickId(r, 'roleID', 'RoleID') === this.selectedRoleId) || null;
  }

  toggleAllMenus(on: boolean) {
    for (const m of this.menus) {
      this.toggleRow(m.key, on);
    }
  }

  save() {
    this.saving = true;
    const payload = {
      roleID: this.selectedRoleId,
      RoleID: this.selectedRoleId,
      rights: this.menus.map(m => ({
        menuKey: m.key,
        MenuKey: m.key,
        isView: !!this.rights[m.key]?.isView,
        IsView: !!this.rights[m.key]?.isView,
        isCreate: !!this.rights[m.key]?.isCreate,
        IsCreate: !!this.rights[m.key]?.isCreate,
        isUpdate: !!this.rights[m.key]?.isUpdate,
        IsUpdate: !!this.rights[m.key]?.isUpdate,
        isDelete: !!this.rights[m.key]?.isDelete,
        IsDelete: !!this.rights[m.key]?.isDelete,
        canAccess: !!(this.rights[m.key]?.isView || this.rights[m.key]?.isCreate ||
          this.rights[m.key]?.isUpdate || this.rights[m.key]?.isDelete),
        CanAccess: !!(this.rights[m.key]?.isView || this.rights[m.key]?.isCreate ||
          this.rights[m.key]?.isUpdate || this.rights[m.key]?.isDelete)
      }))
    };

    this.api.post('/master/role-rights', payload).subscribe({
      next: r => {
        this.saving = false;
        if (r.success) {
          this.message = (r.message || 'Rights saved') + ' — users must log out and log in again to refresh menu.';
          this.alert.toastSuccess('Rights saved successfully');
          this.loadRights();
        } else {
          this.message = r.message || 'Failed';
          this.alert.toastError(this.message);
        }
      },
      error: () => {
        this.saving = false;
        this.alert.toastError('Failed to save role rights');
      }
    });
  }

  openAddRole() {
    this.editingRoleId = 0;
    this.roleName = '';
    this.roleDesc = '';
    this.roleDataScope = 'CompanyAll';
    this.roleIsActive = true;
    this.showRoleModal = true;
  }

  openEditRole(r: any) {
    this.editingRoleId = pickId(r, 'roleID', 'RoleID');
    this.roleName = String(r['roleName'] ?? '');
    this.roleDesc = String(r['description'] ?? '');
    this.roleDataScope = String(r['dataScope'] ?? 'CompanyAll') || 'CompanyAll';
    this.roleIsActive = r['isActive'] !== false && r['isActive'] !== 0;
    this.showRoleModal = true;
  }

  closeRoleModal() {
    if (!this.savingRole) this.showRoleModal = false;
  }

  saveRole() {
    const cleanName = this.roleName.trim();
    if (!cleanName) {
      this.alert.toastError('Role name is required');
      return;
    }

    this.savingRole = true;
    const isEdit = this.editingRoleId > 0;
    const payload = isEdit
      ? {
          roleID: this.editingRoleId,
          roleName: cleanName,
          description: this.roleDesc.trim(),
          dataScope: this.roleDataScope,
          isActive: this.roleIsActive
        }
      : {
          roleName: cleanName,
          description: this.roleDesc.trim(),
          dataScope: this.roleDataScope
        };

    const req = isEdit
      ? this.api.put('/master/roles', payload)
      : this.api.post('/master/roles', payload);

    req.subscribe({
      next: r => {
        this.savingRole = false;
        if (r.success) {
          this.showRoleModal = false;
          this.message = r.message || (isEdit ? 'Role updated' : 'Role added');
          this.alert.toastSuccess(this.message);
          this.loadRoles(!isEdit);
        } else {
          const msg = r.message || 'Could not save role';
          this.alert.toastError(msg);
        }
      },
      error: () => {
        this.savingRole = false;
        this.alert.toastError('Failed to save role');
      }
    });
  }

  configureRightsForRole(r: any) {
    const id = pickId(r, 'roleID', 'RoleID');
    if (id > 0) {
      this.selectedRoleId = id;
      this.activeTab = 'rights';
      this.loadRights();
    }
  }

  isSystemRole(r: any): boolean {
    const id = pickId(r, 'roleID', 'RoleID');
    return [1, 2, 3, 4].includes(id);
  }

  async deleteRole(r: any) {
    const id = pickId(r, 'roleID', 'RoleID');
    if (!id) return;
    const name = String(r['roleName'] ?? 'this role');
    const confirmed = await this.alert.confirmDelete(
      `Delete Role '${name}'?`,
      `Are you sure you want to delete role '${name}'? Users assigned to this role cannot exist.`
    );
    if (!confirmed) return;

    this.api.delete(`/master/roles/${id}`).subscribe({
      next: res => {
        if (res.success) {
          this.alert.toastSuccess(res.message || 'Role deleted');
          this.loadRoles();
        } else {
          this.alert.error('Cannot Delete Role', res.message || 'Delete failed');
        }
      },
      error: () => {
        this.alert.toastError('Failed to delete role');
      }
    });
  }
}
