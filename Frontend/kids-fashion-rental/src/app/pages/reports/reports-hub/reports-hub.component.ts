import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-reports-hub',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="reports-hub">
      <!-- Hero Section -->
      <div class="reports-hero ui-card">
        <div class="hero-content">
          <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
            <a routerLink="/dashboard" class="crumb-home hero"><i class="bi bi-house-door-fill"></i> Home</a>
            <div class="welcome-badge mb-0">
              <i class="bi bi-file-earmark-bar-graph-fill"></i>
              <span>Management Hub</span>
            </div>
          </div>
          <h2>Analytics & Reports</h2>
          <p class="hero-sub">Monitor store performance, track booking lifecycles, and audit payment flows.</p>
        </div>
      </div>

      <!-- Reports Grid -->
      <div class="report-grid">
        <a routerLink="/reports/delivery" class="ui-card report-card stagger-item" style="--i: 0">
          <div class="card-icon-wrap delivery">
            <i class="bi bi-truck"></i>
          </div>
          <div class="card-body">
            <h4>Today Delivery</h4>
            <p>Monitor pending deliveries, record delivery payments, and track dispatch status.</p>
          </div>
          <div class="card-footer">
            <span>Open Report</span>
            <i class="bi bi-arrow-right"></i>
          </div>
        </a>

        <a routerLink="/reports/return" class="ui-card report-card stagger-item" style="--i: 1">
          <div class="card-icon-wrap return">
            <i class="bi bi-arrow-return-left"></i>
          </div>
          <div class="card-body">
            <h4>Today Return</h4>
            <p>Track customer returns, inspect items, calculate extra days, and settle deposit refunds.</p>
          </div>
          <div class="card-footer">
            <span>Open Report</span>
            <i class="bi bi-arrow-right"></i>
          </div>
        </a>

        <a routerLink="/booking/list" class="ui-card report-card stagger-item" style="--i: 2">
          <div class="card-icon-wrap bookings">
            <i class="bi bi-journal-text"></i>
          </div>
          <div class="card-body">
            <h4>Booking Report</h4>
            <p>Search all historical orders, analyze seasonal rentals, and view detailed invoices.</p>
          </div>
          <div class="card-footer">
            <span>Open Report</span>
            <i class="bi bi-arrow-right"></i>
          </div>
        </a>

        <a routerLink="/reports/payments" class="ui-card report-card stagger-item" style="--i: 3">
          <div class="card-icon-wrap payments">
            <i class="bi bi-credit-card-2-front"></i>
          </div>
          <div class="card-body">
            <h4>Payment Report</h4>
            <p>Audit rental earnings, review cash vs online collections, and reconcile transactions.</p>
          </div>
          <div class="card-footer">
            <span>Open Report</span>
            <i class="bi bi-arrow-right"></i>
          </div>
        </a>

        <a routerLink="/booking/calendar" class="ui-card report-card stagger-item" style="--i: 4">
          <div class="card-icon-wrap delivery">
            <i class="bi bi-calendar3"></i>
          </div>
          <div class="card-body">
            <h4>Rental Calendar</h4>
            <p>Visual monthly schedule with daily delivery & return counts and one-click day orders.</p>
          </div>
          <div class="card-footer">
            <span>Open Calendar</span>
            <i class="bi bi-arrow-right"></i>
          </div>
        </a>

        <a routerLink="/system/attendance" class="ui-card report-card stagger-item" style="--i: 5">
          <div class="card-icon-wrap bookings">
            <i class="bi bi-fingerprint"></i>
          </div>
          <div class="card-body">
            <h4>Staff Attendance & Bookings</h4>
            <p>Monitor staff punch-in/out timings, shift durations, and booking counts per team member.</p>
          </div>
          <div class="card-footer">
            <span>Open Register</span>
            <i class="bi bi-arrow-right"></i>
          </div>
        </a>
      </div>
    </div>
  `,
  styles: [`
    .reports-hub {
      max-width: 1560px;
      margin: 0 auto;
    }

    .stagger-item {
      opacity: 0;
      animation: hubReveal 0.45s cubic-bezier(0.16, 1, 0.3, 1) forwards;
      animation-delay: calc(var(--i, 0) * 65ms);
    }

    @keyframes hubReveal {
      from { opacity: 0; transform: translateY(14px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .reports-hero {
      padding: 1.55rem 1.8rem;
      margin-bottom: 1.5rem;
      background: linear-gradient(135deg, #131a30 0%, #1d2642 62%, #2b2321 100%);
      border: 1px solid rgba(212, 139, 62, 0.28);
      position: relative;
      overflow: hidden;
      border-radius: var(--radius-lg);
      box-shadow: 0 16px 32px -12px rgba(15, 23, 42, 0.3);

      &::before {
        content: '';
        position: absolute;
        top: -60px;
        right: -45px;
        width: 240px;
        height: 240px;
        border-radius: 50%;
        background: radial-gradient(circle, rgba(212, 139, 62, 0.28) 0%, transparent 70%);
        pointer-events: none;
      }

      .hero-content {
        position: relative;
        z-index: 1;

        .welcome-badge {
          display: inline-flex;
          align-items: center;
          gap: 0.45rem;
          padding: 0.25rem 0.78rem;
          background: rgba(212, 139, 62, 0.2);
          border: 1px solid rgba(212, 139, 62, 0.35);
          color: #f6e1c6;
          border-radius: 99px;
          font-size: 0.76rem;
          font-weight: 700;
          margin-bottom: 0.55rem;
        }

        h2 {
          margin: 0;
          font-size: 1.7rem;
          font-weight: 800;
          color: #ffffff;
          letter-spacing: -0.02em;
        }

        .hero-sub {
          margin: 0.35rem 0 0;
          color: rgba(226, 232, 240, 0.78);
          font-size: 0.9rem;
        }
      }
    }

    .report-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 1.25rem;
    }

    .report-card {
      padding: 1.5rem;
      text-decoration: none;
      color: inherit;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      background: #ffffff;
      border-radius: var(--radius-lg);
      border: 1px solid var(--border);
      transition: transform var(--transition), box-shadow var(--transition), border-color var(--transition);
      position: relative;
      overflow: hidden;

      &::before {
        content: '';
        position: absolute;
        left: 0;
        top: 0;
        bottom: 0;
        width: 4px;
        background: var(--secondary);
        transition: width var(--transition), background var(--transition);
      }

      &:hover {
        transform: translateY(-4px);
        border-color: rgba(212, 139, 62, 0.4);
        box-shadow: 0 14px 28px -10px rgba(22, 30, 52, 0.14);

        &::before {
          width: 6px;
          background: var(--primary);
        }

        .card-icon-wrap {
          transform: scale(1.08) rotate(-3deg);
        }

        .card-footer {
          color: var(--primary-dark);
          i { transform: translateX(4px); }
        }
      }
    }

    .card-icon-wrap {
      width: 52px;
      height: 52px;
      border-radius: 14px;
      display: grid;
      place-items: center;
      font-size: 1.35rem;
      margin-bottom: 1.15rem;
      transition: transform var(--transition);

      &.delivery { background: rgba(22, 30, 52, 0.08); color: var(--secondary); }
      &.return { background: rgba(212, 139, 62, 0.14); color: var(--primary-dark); }
      &.bookings { background: rgba(16, 185, 129, 0.12); color: #059669; }
      &.payments { background: rgba(234, 88, 12, 0.11); color: #ea580c; }
    }

    .card-body {
      flex: 1;
      h4 {
        margin: 0 0 0.45rem;
        font-size: 1.08rem;
        font-weight: 800;
        color: var(--secondary);
      }
      p {
        margin: 0;
        font-size: 0.85rem;
        color: var(--text-muted);
        line-height: 1.48;
      }
    }

    .card-footer {
      margin-top: 1.35rem;
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 0.82rem;
      font-weight: 700;
      color: var(--secondary);
      border-top: 1px solid var(--border-light);
      padding-top: 0.85rem;
      transition: color var(--transition);

      i {
        color: var(--primary-dark);
        transition: transform var(--transition);
      }
    }

    @media (max-width: 576px) {
      .reports-hero {
        padding: 1.2rem;
        margin-bottom: 1rem;
        .hero-content h2 { font-size: 1.35rem; }
      }
      .report-card {
        padding: 1.15rem;
      }
    }
  `]
})
export class ReportsHubComponent {}
