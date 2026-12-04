import { DatePipe, NgClass } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { NotificationsService } from '../../core/notifications.service';
import { auth } from '../../core/firebase';
import {
  Appointment,
  AppointmentsService,
  AppointmentStatus,
  APPOINTMENT_TYPES,
  BlockedDate,
  CLINIC,
  defaultWeeklyHours,
  formatTime,
  isPast,
  parseIso,
  slotsFor,
  todayIso,
  WeekDaySetting,
} from '../../core/appointments.service';
import { Patient, PatientsService } from '../../core/patients.service';

interface CalendarDay {
  dateIso: string;
  dayNumber: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  appointments: Appointment[];
}

@Component({
  selector: 'app-appointment-list',
  imports: [DatePipe, FormsModule, ReactiveFormsModule, NgClass],
  template: `
    <div class="appt-page-wrap">
      <!-- ============ TOP HEADER ============ -->
      <div class="page-head">
        <div>
          <h1>Appointment Calendar</h1>
          <p class="head-sub">
            @if (viewMode() === 'month') {
              {{ currentMonthAppointments().length }} upcoming appointments in this month
            } @else {
              {{ currentWeekAppointments().length }} upcoming appointments in this week
            }
          </p>
        </div>
        <button type="button" class="btn-new-appt" (click)="openScheduleModal()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          New Appointment
        </button>
      </div>

      <!-- ============ CALENDAR CONTAINER CARD ============ -->
      <div class="cal-card">
        <!-- Controls Toolbar -->
        <div class="cal-toolbar">
          <div class="cal-nav-left">
            <button type="button" class="nav-arrow-btn" (click)="prevPeriod()" title="Previous">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <button type="button" class="nav-arrow-btn" (click)="nextPeriod()" title="Next">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
            <button type="button" class="btn-today" (click)="goToToday()">Today</button>
            <span class="period-title">{{ periodTitle() }}</span>
          </div>

          <!-- View Mode Toggle: [ Month | Week ] -->
          <div class="view-toggle-pill">
            <button type="button" class="toggle-opt" [class.active]="viewMode() === 'month'" (click)="viewMode.set('month')">
              Month
            </button>
            <button type="button" class="toggle-opt" [class.active]="viewMode() === 'week'" (click)="viewMode.set('week')">
              Week
            </button>
          </div>
        </div>

        <!-- ============ CALENDAR GRID ============ -->
        <div class="cal-grid-wrapper">
          <!-- Weekday Headers -->
          <div class="grid-header-row">
            <div class="col-header">SUN</div>
            <div class="col-header">MON</div>
            <div class="col-header">TUE</div>
            <div class="col-header">WED</div>
            <div class="col-header">THU</div>
            <div class="col-header">FRI</div>
            <div class="col-header">SAT</div>
          </div>

          <!-- Month View Grid -->
          @if (viewMode() === 'month') {
            <div class="month-cells-grid">
              @for (day of calendarDays(); track day.dateIso) {
                <div class="cal-cell" [class.other-month]="!day.isCurrentMonth" [class.is-today]="day.isToday" (click)="openDayAppointmentsModal(day)">
                  <div class="cell-top-bar">
                    <span class="day-num" [class.today-badge]="day.isToday">{{ day.dayNumber }}</span>
                    @if (day.appointments.length > 0) {
                      <span class="day-count-badge">{{ day.appointments.length }}</span>
                    }
                  </div>

                  <!-- Appointment Chips List (Max 2 with +X more indicator) -->
                  <div class="cell-appts-list">
                    @for (a of day.appointments.slice(0, 2); track a.id) {
                      <button
                        type="button"
                        class="appt-chip"
                        [ngClass]="getTypeSlug(a.type)"
                        [class.is-cancelled]="a.status === 'cancelled'"
                        [class.is-completed]="a.status === 'completed'"
                        (click)="openDetailModal(a); $event.stopPropagation()"
                      >
                        <span class="chip-dot"></span>
                        <span class="chip-time">{{ a.time }}</span>
                        <span class="chip-name" [class.line-through]="a.status === 'completed'">{{ a.patientName }}</span>
                      </button>
                    }
                    @if (day.appointments.length > 2) {
                      <button type="button" class="btn-more-appts" (click)="openDayAppointmentsModal(day); $event.stopPropagation()">
                        +{{ day.appointments.length - 2 }} more
                      </button>
                    }
                  </div>
                </div>
              }
            </div>
          } @else {
            <!-- Week View Grid -->
            <div class="week-cells-grid">
              @for (day of weekDays(); track day.dateIso) {
                <div class="cal-cell week-cell" [class.is-today]="day.isToday" (click)="openDayAppointmentsModal(day)">
                  <div class="cell-top-bar">
                    <span class="day-num" [class.today-badge]="day.isToday">{{ day.dayNumber }}</span>
                    @if (day.appointments.length > 0) {
                      <span class="day-count-badge">{{ day.appointments.length }}</span>
                    }
                  </div>

                  <!-- Appointment Chips List in Week View (Max 3 with +X more indicator) -->
                  <div class="cell-appts-list">
                    @for (a of day.appointments.slice(0, 3); track a.id) {
                      <button
                        type="button"
                        class="appt-chip"
                        [ngClass]="getTypeSlug(a.type)"
                        [class.is-cancelled]="a.status === 'cancelled'"
                        [class.is-completed]="a.status === 'completed'"
                        (click)="openDetailModal(a); $event.stopPropagation()"
                      >
                        <span class="chip-dot"></span>
                        <span class="chip-time">{{ a.time }}</span>
                        <span class="chip-name" [class.line-through]="a.status === 'completed'">{{ a.patientName }}</span>
                      </button>
                    }
                    @if (day.appointments.length > 3) {
                      <button type="button" class="btn-more-appts" (click)="openDayAppointmentsModal(day); $event.stopPropagation()">
                        +{{ day.appointments.length - 3 }} more
                      </button>
                    }
                  </div>
                </div>
              }
            </div>
          }
        </div>
      </div>

      <!-- ============ AVAILABILITY CARD (Matches Mockup Exactly) ============ -->
      <section class="avail-card">
        <h2 class="section-title">Availability</h2>

        <!-- Card Header: Profile Info on Left, Tabs on Right -->
        <div class="card-head-row">
          <div class="profile-info-block">
            <div class="avatar-icon-circle">
              <span class="avatar-initials">{{ midwifeInitials() }}</span>
            </div>
            <div>
              <h3 class="profile-name">{{ midwifeName() }}</h3>
              <p class="profile-sub">Availability & booking</p>
            </div>
          </div>

          <!-- Availability Tabs -->
          <div class="avail-tabs-bar">
            <button type="button" class="tab-btn" [class.active]="availTab() === 'settings'" (click)="availTab.set('settings')">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
              <span>My Availability</span>
            </button>
            <button type="button" class="tab-btn" [class.active]="availTab() === 'slots'" (click)="availTab.set('slots')">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              <span>Open Slots</span>
            </button>
          </div>
        </div>

        <!-- Tab 1: My Availability -->
        @if (availTab() === 'settings') {
          <div class="avail-tab-content">
            <div class="sub-head-row">
              <h3>Weekly Working Hours</h3>
              <button type="button" class="btn-save-schedule" (click)="saveWeeklySchedule()" [disabled]="savingSchedule()">
                {{ savingSchedule() ? 'Saving…' : 'Save Schedule' }}
              </button>
            </div>

            <div class="weekday-settings-grid">
              @for (w of weeklyHours(); track w.dayIndex) {
                <div class="day-setting-card" [class.is-disabled]="!w.enabled">
                  <div class="day-check-wrap">
                    <input type="checkbox" [id]="'day-' + w.dayIndex" [(ngModel)]="w.enabled">
                    <label [for]="'day-' + w.dayIndex">{{ w.dayName }}</label>
                  </div>

                  @if (w.enabled) {
                    <div class="time-inputs-row">
                      <div class="time-picker-pill">
                        <input type="text" [(ngModel)]="w.startTime" placeholder="08:00 AM">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                      </div>
                      <span class="to-separator">to</span>
                      <div class="time-picker-pill">
                        <input type="text" [(ngModel)]="w.endTime" placeholder="05:00 PM">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                      </div>
                      <div class="duration-select-pill">
                        <select [(ngModel)]="w.slotDuration">
                          <option value="15 min">15 min</option>
                          <option value="30 min">30 min</option>
                          <option value="45 min">45 min</option>
                          <option value="60 min">60 min</option>
                        </select>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>

            <!-- Blocked Dates Section -->
            <div class="blocked-dates-section">
              <div class="blocked-title">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="4" y1="4" x2="20" y2="20"/></svg>
                Blocked Dates (Time Off)
              </div>

              <div class="blocked-input-row">
                <div class="field-wrap">
                  <label>Date</label>
                  <input type="date" [(ngModel)]="newBlockedDate" [min]="today">
                </div>
                <div class="field-wrap flex-1">
                  <label>Reason</label>
                  <input type="text" [(ngModel)]="newBlockedReason" placeholder="Holiday, leave, etc.">
                </div>
                <button type="button" class="btn-add-blocked" (click)="addBlockedDate()">Add</button>
              </div>

              <div class="blocked-list">
                @if (blockedDates().length === 0) {
                  <p class="empty-note">No blocked dates set.</p>
                } @else {
                  @for (b of blockedDates(); track b.date) {
                    <div class="blocked-item">
                      <span><strong>{{ b.date | date: 'mediumDate' }}</strong> — {{ b.reason }}</span>
                      <button type="button" class="btn-del-blocked" (click)="removeBlockedDate(b.date)">✕</button>
                    </div>
                  }
                }
              </div>
            </div>
          </div>
        } @else {
          <!-- Tab 2: Open Slots (Matches Image 1 Exactly) -->
          <div class="avail-tab-content">
            <div class="slot-filter-row">
              <label for="slot-date-select">View slots for</label>
              <div class="custom-select-wrap">
                <select id="slot-date-select" [ngModel]="selectedSlotDate()" (ngModelChange)="selectedSlotDate.set($event)">
                  @for (d of availableSlotDates(); track d.iso) {
                    <option [value]="d.iso">{{ d.label }}</option>
                  }
                </select>
                <svg class="chevron-select-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"/></svg>
              </div>
            </div>

            <!-- 4-Column Grid of 18 Slot Cards (Image 1) -->
            <div class="slots-four-col-grid">
              @for (time of slotsForSelectedDate(); track time) {
                @if (isDateBlocked(selectedSlotDate())) {
                  <div class="slot-card is-booked" style="opacity: 0.65; cursor: not-allowed;">
                    <div class="slot-time-text">{{ time }}</div>
                    <div class="slot-booked-desc">
                      <span class="slot-booked-chip" style="background:#fee2e2; color:#991b1b;">Blocked</span>
                      <span class="slot-patient-label">{{ getBlockedReason(selectedSlotDate()) }}</span>
                    </div>
                  </div>
                } @else if (isSlotOpen(time)) {
                  <div class="slot-card is-open" (click)="openRequestBookingModal(time)" role="button" tabindex="0">
                    <div class="slot-time-text">{{ time }}</div>
                    <div class="slot-status-text">Open</div>
                  </div>
                } @else {
                  <div class="slot-card is-booked" (click)="openBookedSlotDetail(time)" role="button" tabindex="0">
                    <div class="slot-time-text">{{ time }}</div>
                    <div class="slot-booked-desc">
                      <span class="slot-booked-chip" [ngClass]="getTypeSlug(getSlotAppt(time)?.type || '')">
                        {{ getSlotAppt(time)?.type || 'Booked' }}
                      </span>
                      <span class="slot-patient-label">{{ getSlotAppt(time)?.patientName }}</span>
                    </div>
                  </div>
                }
              }
            </div>

            <!-- Types Legend inside Card (Image 1) -->
            <div class="types-legend-bar">
              <strong class="legend-title">Types:</strong>
              <div class="legend-items-list">
                <span class="legend-entry"><span class="color-dot dot-prenatal"></span> Prenatal</span>
                <span class="legend-entry"><span class="color-dot dot-postpartum"></span> Postpartum</span>
                <span class="legend-entry"><span class="color-dot dot-delivery"></span> Delivery</span>
                <span class="legend-entry"><span class="color-dot dot-consultation"></span> Consultation</span>
                <span class="legend-entry"><span class="color-dot dot-followup"></span> Follow-up</span>
                <span class="legend-entry"><span class="color-dot dot-scan"></span> First Trimester Scan</span>
                <span class="legend-entry"><span class="color-dot dot-lab"></span> Lab Test</span>
              </div>
            </div>
          </div>
        }
      </section>

      <!-- ========================================================
           POP-OUT MODAL: SCHEDULE NEW APPOINTMENT
           ======================================================== -->
      @if (showScheduleModal()) {
        <div class="modal-backdrop" (click)="closeScheduleModal()">
          <div class="modal-card" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" aria-labelledby="modal-sched-title">
            <div class="modal-head">
              <div>
                <h2 id="modal-sched-title">Schedule Appointment</h2>
                <p class="modal-sub">Book consultation or visit for a registered patient.</p>
              </div>
              <button type="button" class="btn-close-modal" (click)="closeScheduleModal()" title="Close">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>

            @if (bookingSuccess()) {
              <div class="modal-success-box">
                <div class="success-icon-badge">✓</div>
                <h3>Appointment Scheduled!</h3>
                <p>Appointment confirmed for <strong>{{ bookedPatientName() }}</strong> on {{ scheduledDate() }} at {{ scheduledTime() }}.</p>
                <button type="button" class="btn-submit-modal" (click)="closeScheduleModal()">Done</button>
              </div>
            } @else {
              <form [formGroup]="scheduleForm" (ngSubmit)="submitSchedule()" class="modal-form-content" novalidate>
                @if (scheduleError()) {
                  <div class="modal-alert-error" role="alert">{{ scheduleError() }}</div>
                }

                <div class="form-fields-grid">
                  <!-- Patient Selector (Populated from live registered patients) -->
                  <div class="form-group span-2">
                    <label for="sched-patient">Select Patient <span class="req">*</span></label>
                    @if (patientsList().length === 0) {
                      <div class="no-patient-warn">
                        No registered patients found. Please register a patient first in the Patients section.
                      </div>
                    } @else {
                      <select id="sched-patient" formControlName="patientId" [class.is-bad]="isSchedBad('patientId')">
                        <option value="">Select a registered patient...</option>
                        @for (p of patientsList(); track p.id) {
                          <option [value]="p.id">{{ p.fullName }} ({{ p.email }})</option>
                        }
                      </select>
                    }
                  </div>

                  <!-- Type of Visit -->
                  <div class="form-group span-2">
                    <label for="sched-type">Appointment Type <span class="req">*</span></label>
                    <select id="sched-type" formControlName="type" [class.is-bad]="isSchedBad('type')">
                      <option value="">Select visit type...</option>
                      @for (t of appointmentTypes; track t) {
                        <option [value]="t">{{ t }}</option>
                      }
                    </select>
                  </div>

                  <!-- Date -->
                  <div class="form-group">
                    <label for="sched-date">Date <span class="req">*</span></label>
                    <input id="sched-date" type="date" formControlName="date" [min]="today" [class.is-bad]="isSchedBad('date')" (change)="onDateChanged()">
                  </div>

                  <!-- Time -->
                  <div class="form-group">
                    <label for="sched-time">Time Slot <span class="req">*</span></label>
                    <select id="sched-time" formControlName="time" [class.is-bad]="isSchedBad('time')">
                      <option value="">Select time...</option>
                      @for (s of availableSlotsForBookingDate(); track s) {
                        <option [value]="s">{{ formatSlotTime(s) }}</option>
                      }
                    </select>
                  </div>

                  <!-- Initial Status -->
                  <div class="form-group span-2">
                    <label for="sched-status">Status</label>
                    <select id="sched-status" formControlName="status">
                      <option value="scheduled">Scheduled (Default)</option>
                      <option value="confirmed">Confirmed</option>
                      <option value="requested">Requested</option>
                    </select>
                  </div>

                  <!-- Notes -->
                  <div class="form-group span-2">
                    <label for="sched-notes">Visit Notes / Purpose (Optional)</label>
                    <textarea id="sched-notes" formControlName="notes" rows="2" placeholder="e.g. Regular prenatal checkup, blood pressure monitoring..."></textarea>
                  </div>
                </div>

                <div class="modal-footer-actions">
                  <button type="button" class="btn-cancel-modal" (click)="closeScheduleModal()">Cancel</button>
                  <button type="submit" class="btn-submit-modal" [disabled]="submittingSchedule() || patientsList().length === 0">
                    {{ submittingSchedule() ? 'Scheduling…' : 'Schedule Appointment' }}
                  </button>
                </div>
              </form>
            }
          </div>
        </div>
      }

      <!-- ========================================================
           POP-OUT MODAL: APPOINTMENT DETAILS & STATUS
           ======================================================== -->
      @if (selectedAppt(); as a) {
        <div class="modal-backdrop" (click)="closeDetailModal()">
          <div class="modal-card detail-modal-card" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
            <!-- Header: Icon, Patient Name, Date/Time subtext, Close icon -->
            <div class="detail-card-head">
              <div class="detail-head-left">
                <div class="detail-head-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                    <line x1="16" y1="2" x2="16" y2="6"/>
                    <line x1="8" y1="2" x2="8" y2="6"/>
                    <line x1="3" y1="10" x2="21" y2="10"/>
                  </svg>
                </div>
                <div class="detail-head-info">
                  <h3 class="detail-patient-name" [class.line-through]="a.status === 'completed'">{{ a.patientName }}</h3>
                  <p class="detail-datetime-sub">{{ a.date | date: 'EEEE, MMM d, y' }} &middot; {{ a.time }}</p>
                </div>
              </div>
              <button type="button" class="btn-detail-x" (click)="closeDetailModal()" title="Close" aria-label="Close">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>

            <!-- Body Key-Values -->
            <div class="detail-card-body">
              <div class="detail-field-row">
                <span class="detail-field-label">Type</span>
                <span class="detail-field-val">{{ a.type }}</span>
              </div>

              <div class="detail-field-row">
                <span class="detail-field-label">Status</span>
                <div class="status-pill-wrapper">
                  <button
                    type="button"
                    class="status-badge-pill"
                    [ngClass]="'pill-' + a.status"
                    (click)="toggleStatusMenu()"
                    [disabled]="actionLoading()"
                    title="Click to change status"
                  >
                    <span>{{ getStatusLabel(a.status) }}</span>
                    <svg class="chevron-micro" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
                  </button>

                  @if (statusMenuOpen()) {
                    <div class="status-dropdown-menu" (click)="$event.stopPropagation()">
                      <div class="status-dropdown-title">Change Status</div>
                      @for (st of allStatuses; track st.id) {
                        <button
                          type="button"
                          class="status-dropdown-item"
                          [class.is-active]="a.status === st.id"
                          (click)="changeAppointmentStatus(a, st.id)"
                        >
                          <span class="status-dot-bullet" [ngClass]="'bullet-' + st.id"></span>
                          <span class="status-dropdown-text">{{ st.label }}</span>
                          @if (a.status === st.id) {
                            <svg class="check-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                          }
                        </button>
                      }
                    </div>
                  }
                </div>
              </div>

              <div class="detail-field-row">
                <span class="detail-field-label">Duration</span>
                <span class="detail-field-val">30 min</span>
              </div>

              <div class="detail-reason-block">
                <span class="detail-field-label">Reason</span>
                <div class="detail-reason-box">
                  {{ a.notes || (a.type ? a.type + ' visit' : 'Routine check-up') }}
                </div>
              </div>
            </div>

            <!-- Bottom Action Buttons: Close & Mark Complete -->
            <div class="detail-modal-footer">
              <button type="button" class="btn-detail-cancel" (click)="closeDetailModal()">
                Close
              </button>
              @if (a.status !== 'completed' && a.status !== 'cancelled') {
                <button
                  type="button"
                  class="btn-detail-complete-purple"
                  (click)="markComplete(a)"
                  [disabled]="actionLoading()"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                  <span>Mark Complete</span>
                </button>
              }
            </div>
          </div>
        </div>
      }

      <!-- ========================================================
           POP-OUT MODAL: DAY APPOINTMENTS (Clicking date or +X more)
           ======================================================== -->
      @if (selectedDay(); as d) {
        <div class="modal-backdrop" (click)="closeDayAppointmentsModal()">
          <div class="modal-card day-appts-modal-card" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" style="max-width: 520px;">
            <div class="modal-head">
              <div>
                <h3 style="margin:0; font-size:18px; font-weight:700; color:#271442;">
                  {{ d.dateIso | date: 'EEEE, MMMM d, y' }}
                </h3>
                <p class="modal-sub" style="margin:3px 0 0; color:#6b7280; font-size:13px;">
                  {{ d.appointments.length }} appointment(s) scheduled for this day
                </p>
              </div>
              <button type="button" class="btn-close-modal" (click)="closeDayAppointmentsModal()" title="Close">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>

            <div class="day-modal-body" style="padding: 16px 20px; max-height: 380px; overflow-y: auto;">
              @if (d.appointments.length === 0) {
                <div style="text-align:center; padding: 30px 10px; color: #9ca3af;">
                  <p style="margin:0 0 10px;">No appointments scheduled for this date.</p>
                  <button type="button" class="btn-submit-modal" style="display:inline-flex; width:auto; padding:8px 16px; font-size:12.5px;" (click)="closeDayAppointmentsModal(); openScheduleModal()">
                    + Schedule Appointment
                  </button>
                </div>
              } @else {
                <div style="display:flex; flex-direction:column; gap:8px;">
                  @for (a of d.appointments; track a.id) {
                    <div
                      style="display:flex; align-items:center; justify-content:space-between; padding:10px 12px; background:#faf7fd; border:1px solid #ebe5f5; border-radius:8px; cursor:pointer;"
                      [style.background]="a.status === 'completed' ? '#f0fdf4' : (a.status === 'cancelled' ? '#f9fafb' : '#faf7fd')"
                      (click)="closeDayAppointmentsModal(); openDetailModal(a)"
                    >
                      <div style="display:flex; align-items:center; gap:10px;">
                        <span style="font-weight:700; font-size:13px; color:#4a154b; min-width:55px;">{{ a.time }}</span>
                        <div>
                          <strong [class.line-through]="a.status === 'completed'" style="display:block; font-size:13.5px; color:#1e1b26;">{{ a.patientName }}</strong>
                          <span style="font-size:12px; color:#6b7280;">{{ a.notes || a.type }}</span>
                        </div>
                      </div>
                      <div style="display:flex; align-items:center; gap:8px;">
                        <span class="slot-booked-chip" [ngClass]="getTypeSlug(a.type)">{{ a.type }}</span>
                        <span class="status-badge-pill" [ngClass]="'pill-' + a.status" style="font-size:11px; padding:3px 8px;">{{ getStatusLabel(a.status) }}</span>
                        @if (a.status !== 'completed' && a.status !== 'cancelled') {
                          <button
                            type="button"
                            (click)="markComplete(a); $event.stopPropagation()"
                            title="Mark Complete"
                            style="display:inline-flex; align-items:center; gap:3px; padding:3px 8px; font-size:11px; font-weight:600; border-radius:6px; border:1px solid #059669; background:#ecfdf5; color:#065f46; cursor:pointer;"
                          >
                            ✓ Done
                          </button>
                        }
                      </div>
                    </div>
                  }
                </div>
              }
            </div>

            <div class="modal-footer-actions" style="padding: 12px 20px; border-top: 1px solid #f1f5f9; display:flex; justify-content:space-between; align-items:center;">
              <button type="button" class="btn-cancel-modal" (click)="closeDayAppointmentsModal()">Close</button>
              <button type="button" class="btn-submit-modal" style="width:auto; padding:8px 18px;" (click)="closeDayAppointmentsModal(); openScheduleModal()">
                + New Appointment
              </button>
            </div>
          </div>
        </div>
      }

      <!-- ========================================================
           POP-OUT MODAL: BLOCK DATE (TIME OFF)
           ======================================================== -->
      @if (showBlockedModal()) {
        <div class="modal-backdrop" (click)="closeBlockedModal()">
          <div class="modal-card" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" aria-labelledby="modal-block-title" style="max-width: 440px;">
            <div class="modal-head">
              <div>
                <h2 id="modal-block-title">Block Date (Time Off)</h2>
                <p class="modal-sub">Set clinic holidays or personal leave. Appointments cannot be scheduled on blocked days.</p>
              </div>
              <button type="button" class="btn-close-modal" (click)="closeBlockedModal()" title="Close">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>

            <form (ngSubmit)="submitBlockedModal()" class="modal-form-content">
              <div class="form-fields-grid" style="display:flex; flex-direction:column; gap:14px;">
                <div class="form-group">
                  <label for="modal-block-date">Select Date <span class="req">*</span></label>
                  <input id="modal-block-date" type="date" [(ngModel)]="newBlockedDate" name="modalBlockedDate" [min]="today" required>
                </div>

                <div class="form-group">
                  <label for="modal-block-reason">Reason (Holiday, Leave, Renovation)</label>
                  <input id="modal-block-reason" type="text" [(ngModel)]="newBlockedReason" name="modalBlockedReason" placeholder="e.g. National Holiday, Facility Cleaning, Leave">
                </div>
              </div>

              <div class="modal-footer-actions" style="margin-top: 18px;">
                <button type="button" class="btn-cancel-modal" (click)="closeBlockedModal()">Cancel</button>
                <button type="submit" class="btn-submit-modal" [disabled]="!newBlockedDate">
                  Block Date
                </button>
              </div>
            </form>
          </div>
        </div>
      }

      <!-- ========================================================
           POP-OUT MODAL: AFFECTED APPOINTMENTS CONFLICT WARNING
           ======================================================== -->
      @if (showConflictModal()) {
        <div class="modal-backdrop" (click)="cancelConflictBlock()">
          <div class="modal-card" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" aria-labelledby="modal-conflict-title" style="max-width: 500px;">
            <div class="modal-head" style="border-bottom: 1px solid #fee2e2; background: #fff5f5; padding: 16px 20px; border-radius: 12px 12px 0 0;">
              <div>
                <div style="display:flex; align-items:center; gap:8px; color: #b91c1c; font-weight: 700; font-size: 16px;">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                  <span id="modal-conflict-title">Appointments Scheduled on This Date</span>
                </div>
                <p class="modal-sub" style="margin: 4px 0 0; color: #7f1d1d; font-size: 12.5px;">
                  There are <strong>{{ conflictingAppointments().length }}</strong> appointment(s) already scheduled on {{ pendingBlockedDate()?.date | date: 'EEEE, MMM d, y' }}.
                </p>
              </div>
              <button type="button" class="btn-close-modal" (click)="cancelConflictBlock()" title="Close">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>

            <div class="modal-form-content" style="padding: 18px 20px;">
              <p style="font-size: 13px; color: #475569; margin: 0 0 12px; line-height: 1.45;">
                Blocking this date will flag the day as Time Off. The affected patients below will receive notifications to reschedule their visits:
              </p>

              <div style="max-height: 180px; overflow-y: auto; border: 1px solid #f1f5f9; border-radius: 8px; background: #fafafa; padding: 6px 10px;">
                @for (appt of conflictingAppointments(); track appt.id) {
                  <div style="display:flex; justify-content:space-between; align-items:center; padding: 8px 6px; border-bottom: 1px solid #f1f5f9;">
                    <div>
                      <strong style="font-size: 13px; color: #1e293b; display:block;">{{ appt.patientName }}</strong>
                      <span style="font-size: 11.5px; color: #64748b;">{{ appt.time }} · {{ appt.type }}</span>
                    </div>
                    <span class="slot-booked-chip" [ngClass]="getTypeSlug(appt.type)">{{ appt.type }}</span>
                  </div>
                }
              </div>

              <div class="modal-footer-actions" style="margin-top: 18px; display:flex; justify-content:flex-end; gap: 10px;">
                <button type="button" class="btn-cancel-modal" (click)="cancelConflictBlock()">Keep Date Open</button>
                <button type="button" class="btn-submit-modal" style="background:#dc2626; border-color:#dc2626;" (click)="confirmBlockWithConflicts()" [disabled]="confirmingConflictBlock()">
                  {{ confirmingConflictBlock() ? 'Processing…' : 'Confirm Block & Notify Patients' }}
                </button>
              </div>
            </div>
          </div>
        </div>
      }

      <!-- ========================================================
           POP-OUT MODAL: REQUEST BOOKING (Images 2, 3, 4)
           ======================================================== -->
      @if (showRequestBookingModal()) {
        <div class="modal-backdrop-overlay" (click)="closeRequestBookingModal()">
          <div class="modal-booking-box" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" aria-labelledby="modal-req-title">
            <div class="modal-booking-head">
              <div>
                <h3 id="modal-req-title" class="booking-dialog-title">Request Booking</h3>
                <p class="booking-dialog-sub">{{ getRequestBookingSubtitle() }}</p>
              </div>
              <button type="button" class="btn-modal-close" (click)="closeRequestBookingModal()" title="Close dialog">✕</button>
            </div>

            @if (requestBookingError()) {
              <div class="modal-alert-box" role="alert">{{ requestBookingError() }}</div>
            }

            <div class="modal-booking-form">
              <div class="form-group-block">
                <label for="req-patient-select" class="field-label-row">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                    <circle cx="12" cy="7" r="4"/>
                  </svg>
                  <span>Patient</span>
                </label>
                <div class="booking-select-wrapper">
                  <select id="req-patient-select" [(ngModel)]="requestBookingPatientId">
                    <option value="" disabled selected>Select patient...</option>
                    @for (p of patientsList(); track p.id) {
                      <option [value]="p.id">{{ p.fullName }}</option>
                    }
                  </select>
                  <svg class="select-chevron-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"/></svg>
                </div>
              </div>

              <div class="form-group-block">
                <label for="req-type-select" class="field-label-row">
                  <span>Appointment type</span>
                </label>
                <div class="booking-select-wrapper">
                  <select id="req-type-select" [(ngModel)]="requestBookingType">
                    <option value="Prenatal">Prenatal</option>
                    <option value="Postpartum">Postpartum</option>
                    <option value="Consultation">Consultation</option>
                    <option value="Follow-up">Follow-up</option>
                    <option value="Lab Test">Lab Test</option>
                    <option value="First Trimester Scan">First Trimester Scan</option>
                    <option value="Delivery">Delivery</option>
                  </select>
                  <svg class="select-chevron-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"/></svg>
                </div>
              </div>

              <button
                type="button"
                class="btn-submit-request"
                (click)="submitRequestBooking()"
                [disabled]="!requestBookingPatientId || submittingRequestBooking()"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="10"/>
                  <polyline points="9 12 11 14 15 10"/>
                </svg>
                <span>{{ submittingRequestBooking() ? 'Submitting…' : 'Submit Request' }}</span>
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .appt-page-wrap {
      max-width: 1240px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    /* Header */
    .page-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 14px;
    }

    .page-head h1 {
      margin: 0;
      font-size: 22px;
      font-weight: 700;
      color: #271442;
      letter-spacing: -0.01em;
    }

    .head-sub {
      margin: 4px 0 0;
      font-size: 12.5px;
      color: #7a7189;
    }

    .btn-new-appt {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      background: #361759;
      color: #ffffff;
      padding: 8px 20px;
      border: none;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(54, 23, 89, 0.25);
      transition: transform 0.15s, background 0.15s;
    }

    .btn-new-appt svg {
      width: 14px;
      height: 14px;
    }

    .btn-new-appt:hover {
      background: #492178;
      transform: translateY(-1px);
    }

    /* ============ CALENDAR CARD ============ */
    .cal-card {
      background: #ffffff;
      border: 1px solid #ebe5f5;
      border-radius: 14px;
      padding: 18px 20px;
      box-shadow: 0 4px 14px rgba(50, 24, 78, 0.03);
    }

    .cal-toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 14px;
      flex-wrap: wrap;
      margin-bottom: 16px;
    }

    .cal-nav-left {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .nav-arrow-btn {
      width: 32px;
      height: 32px;
      border-radius: 8px;
      border: 1px solid #e5dff0;
      background: #ffffff;
      color: #432b68;
      display: grid;
      place-items: center;
      cursor: pointer;
      transition: background 0.15s;
    }

    .nav-arrow-btn svg {
      width: 14px;
      height: 14px;
    }

    .nav-arrow-btn:hover {
      background: #f7f3fc;
      border-color: #6b4fa3;
    }

    .btn-today {
      padding: 6px 14px;
      border-radius: 8px;
      border: 1px solid #e5dff0;
      background: #ffffff;
      color: #432b68;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.15s;
    }

    .btn-today:hover {
      background: #f7f3fc;
      border-color: #6b4fa3;
    }

    .period-title {
      margin-left: 8px;
      font-size: 15.5px;
      font-weight: 700;
      color: #271442;
    }

    /* Toggle: [ Month | Week ] */
    .view-toggle-pill {
      display: flex;
      background: #f0eaf8;
      padding: 3px;
      border-radius: 999px;
    }

    .toggle-opt {
      padding: 5px 14px;
      border-radius: 999px;
      border: none;
      background: transparent;
      color: #6a5e80;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .toggle-opt.active {
      background: #361759;
      color: #ffffff;
      box-shadow: 0 2px 6px rgba(54, 23, 89, 0.25);
    }

    /* Grid Structure */
    .cal-grid-wrapper {
      border: 1px solid #ebe5f5;
      border-radius: 10px;
      overflow: hidden;
    }

    .grid-header-row {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      background: #faf8fd;
      border-bottom: 1px solid #ebe5f5;
    }

    .col-header {
      padding: 10px 8px;
      text-align: center;
      font-size: 11px;
      font-weight: 700;
      color: #7a7189;
      letter-spacing: 0.05em;
    }

    .month-cells-grid {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      background: #ebe5f5;
      gap: 1px;
    }

    .week-cells-grid {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      background: #ebe5f5;
      gap: 1px;
    }

    .cal-cell {
      background: #ffffff;
      height: 104px;
      min-height: 104px;
      max-height: 104px;
      padding: 6px 8px;
      display: flex;
      flex-direction: column;
      gap: 3px;
      overflow: hidden;
      box-sizing: border-box;
      cursor: pointer;
      transition: background 0.12s;
    }

    .cal-cell:hover {
      background: #faf7fd;
    }

    .cal-cell.other-month {
      background: #fcfbfe;
      opacity: 0.6;
    }

    .week-cell {
      height: 140px;
      min-height: 140px;
      max-height: 140px;
    }

    .btn-more-appts {
      background: #f3e8ff;
      color: #6b21a8;
      border: 1px solid #e9d5ff;
      border-radius: 4px;
      padding: 2px 6px;
      font-size: 10px;
      font-weight: 700;
      cursor: pointer;
      text-align: center;
      transition: background 0.1s;
      width: 100%;
      box-sizing: border-box;
    }

    .btn-more-appts:hover {
      background: #e9d5ff;
      color: #581c87;
    }

    .cell-top-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .day-num {
      font-size: 12px;
      font-weight: 600;
      color: #4a3d60;
      width: 22px;
      height: 22px;
      display: grid;
      place-items: center;
      border-radius: 50%;
    }

    .day-num.today-badge {
      background: #361759;
      color: #ffffff;
      font-weight: 700;
    }

    .day-count-badge {
      font-size: 10.5px;
      color: #8c829e;
      font-weight: 600;
    }

    /* Appointment Chips */
    .cell-appts-list {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .appt-chip {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 3px 6px;
      border-radius: 5px;
      border: none;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      text-align: left;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      transition: transform 0.1s, box-shadow 0.1s;
    }

    .appt-chip:hover {
      transform: translateY(-1px);
      box-shadow: 0 2px 6px rgba(0,0,0,0.1);
    }

    .chip-dot {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .chip-time {
      font-weight: 700;
      font-size: 10.5px;
      opacity: 0.85;
    }

    .chip-name {
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Colors per Appointment Type */
    .type-prenatal { background: #f3e8ff; color: #6b21a8; }
    .type-prenatal .chip-dot { background: #8b5cf6; }

    .type-postpartum { background: #fce7f3; color: #9d174d; }
    .type-postpartum .chip-dot { background: #ec4899; }

    .type-delivery { background: #fee2e2; color: #991b1b; }
    .type-delivery .chip-dot { background: #ef4444; }

    .type-consultation { background: #e0f2fe; color: #075985; }
    .type-consultation .chip-dot { background: #0284c7; }

    .type-followup { background: #dcfce7; color: #166534; }
    .type-followup .chip-dot { background: #16a34a; }

    .type-scan { background: #e0e7ff; color: #3730a3; }
    .type-scan .chip-dot { background: #4f46e5; }

    .type-lab { background: #fef3c7; color: #92400e; }
    .type-lab .chip-dot { background: #d97706; }

    .type-default { background: #f3f4f6; color: #374151; }
    .type-default .chip-dot { background: #6b7280; }

    /* ============ AVAILABILITY CARD ============ */
    .avail-card {
      background: #ffffff;
      border: 1px solid #ebe5f5;
      border-radius: 14px;
      padding: 18px 20px;
      box-shadow: 0 4px 14px rgba(50, 24, 78, 0.03);
    }

    .section-title {
      margin: 0 0 12px;
      font-size: 16px;
      font-weight: 700;
      color: #271442;
    }

    .avail-tabs-bar {
      display: flex;
      gap: 20px;
      border-bottom: 1.5px solid #ebe5f5;
      margin-bottom: 16px;
    }

    .tab-btn {
      display: flex;
      align-items: center;
      gap: 7px;
      padding: 8px 4px 10px;
      border: none;
      background: transparent;
      font-size: 13px;
      font-weight: 600;
      color: #7a7189;
      cursor: pointer;
      position: relative;
      transition: color 0.15s;
    }

    .tab-btn svg {
      width: 15px;
      height: 15px;
    }

    .tab-btn.active {
      color: #361759;
    }

    .tab-btn.active::after {
      content: '';
      position: absolute;
      bottom: -1.5px;
      left: 0;
      right: 0;
      height: 2px;
      background: #361759;
    }

    .sub-head-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 14px;
    }

    .sub-head-row h3 {
      margin: 0;
      font-size: 13.5px;
      font-weight: 700;
      color: #2a1647;
    }

    .btn-save-schedule {
      padding: 6.5px 16px;
      border-radius: 999px;
      border: none;
      background: #361759;
      color: #ffffff;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.15s;
    }

    .btn-save-schedule:hover {
      background: #4a2179;
    }

    /* Weekday settings cards */
    .weekday-settings-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px 14px;
    }

    .day-setting-card {
      border: 1px solid #ebe5f5;
      border-radius: 10px;
      padding: 10px 14px;
      background: #fdfcff;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }

    .day-setting-card.is-disabled {
      opacity: 0.6;
      background: #fbfafd;
    }

    .day-check-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      font-weight: 600;
      color: #2a1647;
    }

    .time-inputs-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .time-picker-pill {
      display: flex;
      align-items: center;
      gap: 5px;
      border: 1px solid #ebe5f5;
      border-radius: 8px;
      background: #ffffff;
      padding: 4px 8px;
    }

    .time-picker-pill input {
      border: none;
      outline: none;
      font-size: 12px;
      width: 65px;
      color: #2a1647;
      font-weight: 500;
    }

    .time-picker-pill svg {
      width: 13px;
      height: 13px;
      color: #8c829e;
    }

    .to-separator {
      font-size: 11.5px;
      color: #8c829e;
    }

    .duration-select-pill select {
      border: 1px solid #ebe5f5;
      border-radius: 8px;
      background: #ffffff;
      padding: 4px 6px;
      font-size: 12px;
      color: #2a1647;
      font-weight: 500;
      outline: none;
    }

    /* Blocked Dates Section */
    .blocked-dates-section {
      margin-top: 18px;
      padding-top: 16px;
      border-top: 1px solid #f0eaf8;
    }

    .blocked-title {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      font-weight: 700;
      color: #b91c1c;
      margin-bottom: 10px;
    }

    .blocked-title svg {
      width: 15px;
      height: 15px;
    }

    .blocked-input-row {
      display: flex;
      align-items: flex-end;
      gap: 10px;
      margin-bottom: 12px;
      flex-wrap: wrap;
    }

    .field-wrap {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .field-wrap.flex-1 {
      flex: 1;
      min-width: 180px;
    }

    .field-wrap label {
      font-size: 11.5px;
      font-weight: 600;
      color: #7a7189;
    }

    .field-wrap input {
      padding: 6.5px 10px;
      border: 1px solid #ebe5f5;
      border-radius: 8px;
      font-size: 12.5px;
      outline: none;
    }

    .btn-add-blocked {
      padding: 6.5px 14px;
      border-radius: 8px;
      border: 1px solid #d8cde9;
      background: #ffffff;
      color: #361759;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }

    .btn-add-blocked:hover {
      background: #f7f3fc;
    }

    .empty-note {
      font-size: 12.5px;
      color: #8c829e;
      margin: 6px 0;
    }

    .blocked-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 6px 10px;
      border-radius: 6px;
      background: #fff1f2;
      border: 1px solid #ffe4e6;
      font-size: 12px;
      color: #9f1239;
      margin-bottom: 6px;
    }

    .btn-del-blocked {
      background: transparent;
      border: none;
      color: #be123c;
      cursor: pointer;
      font-size: 13px;
    }

    /* Card Head Row with Profile */
    .card-head-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
      padding-bottom: 16px;
      margin-bottom: 16px;
      border-bottom: 1px solid #f2ecf8;
    }

    .profile-info-block {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .avatar-icon-circle {
      width: 42px;
      height: 42px;
      border-radius: 50%;
      background: #f3ecfb;
      border: 1.5px solid #d4c8e8;
      display: grid;
      place-items: center;
      color: #4a287c;
      font-weight: 700;
      font-size: 14.5px;
      letter-spacing: 0.02em;
      flex-shrink: 0;
    }

    .avatar-initials {
      line-height: 1;
    }

    .avatar-icon-circle svg {
      width: 20px;
      height: 20px;
    }

    .profile-name {
      margin: 0;
      font-size: 16.5px;
      font-weight: 700;
      color: #271442;
      line-height: 1.25;
    }

    .profile-sub {
      margin: 2px 0 0;
      font-size: 12.5px;
      color: #7b7189;
    }

    /* Open Slots Tab */
    .slot-filter-row {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-bottom: 18px;
    }

    .slot-filter-row label {
      font-size: 12px;
      font-weight: 500;
      color: #6a5e80;
    }

    .custom-select-wrap {
      position: relative;
      display: inline-block;
      width: 200px;
    }

    .custom-select-wrap select {
      width: 100%;
      padding: 7px 32px 7px 12px;
      border-radius: 8px;
      border: 1px solid #dcd5e7;
      background: #ffffff;
      font-size: 13px;
      font-weight: 600;
      color: #271442;
      appearance: none;
      outline: none;
      cursor: pointer;
    }

    .custom-select-wrap select:focus {
      border-color: #6b4fa3;
    }

    .chevron-select-svg {
      position: absolute;
      right: 10px;
      top: 50%;
      transform: translateY(-50%);
      width: 14px;
      height: 14px;
      color: #6b5d84;
      pointer-events: none;
    }

    /* 4-Column Grid of Slots (Image 1) */
    .slots-four-col-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 14px;
      margin-bottom: 24px;
    }

    @media (max-width: 900px) {
      .slots-four-col-grid {
        grid-template-columns: repeat(2, 1fr);
      }
    }

    @media (max-width: 520px) {
      .slots-four-col-grid {
        grid-template-columns: 1fr;
      }
    }

    .slot-card {
      border-radius: 12px;
      padding: 15px 14px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      cursor: pointer;
      user-select: none;
      transition: all 0.16s ease;
    }

    .slot-card.is-open {
      background: #edfbf4;
      border: 1.5px solid #a7f3d0;
    }

    .slot-card.is-open .slot-time-text {
      font-size: 15px;
      font-weight: 700;
      color: #047857;
      letter-spacing: 0.01em;
    }

    .slot-card.is-open .slot-status-text {
      font-size: 13px;
      font-weight: 500;
      color: #059669;
    }

    .slot-card.is-open:hover {
      background: #dcfce7;
      border-color: #86efac;
      transform: translateY(-2px);
      box-shadow: 0 4px 14px rgba(16, 185, 129, 0.18);
    }

    .slot-card.is-booked {
      background: #faf8fd;
      border: 1.5px solid #e7dff2;
      opacity: 0.92;
    }

    .slot-card.is-booked .slot-time-text {
      font-size: 14px;
      font-weight: 700;
      color: #4a3d60;
    }

    .slot-booked-desc {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
    }

    .slot-booked-chip {
      display: inline-block;
      font-size: 10.5px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
    }

    .slot-patient-label {
      font-size: 11.5px;
      color: #7a7189;
      max-width: 150px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .slot-card.is-booked:hover {
      background: #f4eefb;
      border-color: #cbbbe3;
      transform: translateY(-1px);
    }

    /* Types Legend Bar (Image 1) */
    .types-legend-bar {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
      padding-top: 18px;
      border-top: 1px solid #f2ecf8;
      font-size: 12.5px;
    }

    .legend-title {
      font-weight: 700;
      color: #271442;
      margin-right: 2px;
    }

    .legend-items-list {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
    }

    .legend-entry {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: #554869;
      font-size: 12.5px;
      font-weight: 500;
    }

    .color-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .dot-prenatal { background: #9333ea; }
    .dot-postpartum { background: #ec4899; }
    .dot-delivery { background: #ef4444; }
    .dot-consultation { background: #0284c7; }
    .dot-followup { background: #10b981; }
    .dot-scan { background: #6366f1; }
    .dot-lab { background: #f59e0b; }

    /* Pop-Out Modal: Request Booking (Images 2, 3, 4) */
    .modal-backdrop-overlay {
      position: fixed;
      inset: 0;
      background: rgba(18, 10, 32, 0.5);
      backdrop-filter: blur(2px);
      z-index: 1000;
      display: grid;
      place-items: center;
      padding: 16px;
    }

    .modal-booking-box {
      background: #ffffff;
      border-radius: 18px;
      padding: 24px 26px 22px;
      max-width: 440px;
      width: 100%;
      box-shadow: 0 20px 45px rgba(25, 12, 45, 0.2);
      border: 1px solid rgba(220, 214, 232, 0.5);
      display: flex;
      flex-direction: column;
    }

    .modal-booking-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 18px;
    }

    .booking-dialog-title {
      margin: 0;
      font-size: 19px;
      font-weight: 700;
      color: #271442;
    }

    .booking-dialog-sub {
      margin: 4px 0 0;
      font-size: 13.5px;
      color: #7b7189;
    }

    .btn-modal-close {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      border: none;
      background: transparent;
      color: #7b7189;
      font-size: 17px;
      display: grid;
      place-items: center;
      cursor: pointer;
    }

    .btn-modal-close:hover {
      background: #f4eefb;
      color: #271442;
    }

    .modal-alert-box {
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #b91c1c;
      padding: 8px 12px;
      border-radius: 8px;
      font-size: 12.5px;
      margin-bottom: 14px;
    }

    .modal-booking-form {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .form-group-block {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .field-label-row {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      font-weight: 600;
      color: #6b5d84;
    }

    .field-label-row svg {
      width: 15px;
      height: 15px;
      color: #6b5d84;
    }

    .booking-select-wrapper {
      position: relative;
      width: 100%;
    }

    .booking-select-wrapper select {
      width: 100%;
      padding: 10px 36px 10px 14px;
      border-radius: 10px;
      border: 1.5px solid #d4c8e8;
      background: #ffffff;
      color: #271442;
      font-size: 14px;
      font-weight: 500;
      appearance: none;
      outline: none;
      cursor: pointer;
    }

    .booking-select-wrapper select:focus {
      border-color: #795290;
      box-shadow: 0 0 0 3px rgba(121, 82, 144, 0.15);
    }

    .select-chevron-icon {
      position: absolute;
      right: 12px;
      top: 50%;
      transform: translateY(-50%);
      width: 15px;
      height: 15px;
      color: #6b5d84;
      pointer-events: none;
    }

    .btn-submit-request {
      margin-top: 6px;
      width: 100%;
      padding: 11px 16px;
      border-radius: 10px;
      background: #8c77a8;
      color: #ffffff;
      border: none;
      font-size: 14px;
      font-weight: 600;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      cursor: pointer;
      transition: background 0.15s ease, transform 0.15s ease;
      box-shadow: 0 2px 8px rgba(140, 119, 168, 0.25);
    }

    .btn-submit-request svg {
      width: 16px;
      height: 16px;
    }

    .btn-submit-request:hover:not(:disabled) {
      background: #795290;
      transform: translateY(-1px);
    }

    .btn-submit-request:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    /* Already Booked List */
    .booked-section {
      margin-top: 18px;
      padding-top: 14px;
      border-top: 1px solid #ebe5f5;
    }

    .booked-section h4 {
      margin: 0 0 10px;
      font-size: 11.5px;
      font-weight: 700;
      color: #7a7189;
      letter-spacing: 0.05em;
    }

    .booked-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .booked-item-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 8px 12px;
      border-radius: 8px;
      background: #faf8fd;
      border: 1px solid #f0eaf8;
      font-size: 12.5px;
      cursor: pointer;
      transition: background 0.15s;
    }

    .booked-item-row:hover {
      background: #f3eff9;
    }

    .booked-info {
      color: #271442;
    }

    .booked-type-pill {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 600;
      margin-left: 6px;
    }

    .status-tag {
      font-size: 11px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
      text-transform: capitalize;
    }

    .status-scheduled { background: #e0f2fe; color: #0284c7; }
    .status-confirmed { background: #ede9fe; color: #6d28d9; }
    .status-cancelled { background: #fee2e2; color: #dc2626; }
    .status-completed { background: #d1fae5; color: #059669; }
    .status-requested { background: #fef3c7; color: #b45309; }

    /* ============ LEGEND CARD ============ */
    .legend-card {
      background: #ffffff;
      border: 1px solid #ebe5f5;
      border-radius: 12px;
      padding: 12px 18px;
      display: flex;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
      font-size: 12px;
      color: #554869;
    }

    .legend-label {
      font-weight: 700;
      color: #271442;
    }

    .legend-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-weight: 500;
    }

    .legend-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }

    .dot-prenatal { background: #8b5cf6; }
    .dot-postpartum { background: #ec4899; }
    .dot-delivery { background: #ef4444; }
    .dot-consultation { background: #06b6d4; }
    .dot-followup { background: #10b981; }
    .dot-scan { background: #3b82f6; }
    .dot-lab { background: #f59e0b; }

    /* ============ MODAL POP-OUT ============ */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(26, 12, 42, 0.6);
      backdrop-filter: blur(5px);
      -webkit-backdrop-filter: blur(5px);
      z-index: 1000;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      animation: fadeIn 0.15s ease-out;
    }

    .modal-card {
      background: #ffffff;
      border-radius: 16px;
      width: 100%;
      max-width: 580px;
      max-height: 90vh;
      display: flex;
      flex-direction: column;
      box-shadow: 0 20px 60px rgba(35, 12, 60, 0.35);
      border: 1px solid rgba(110, 79, 168, 0.15);
      animation: scaleIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      overflow: hidden;
    }

    .modal-card.detail-modal {
      max-width: 480px;
    }

    @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
    @keyframes scaleIn { from { opacity: 0; transform: scale(0.95) translateY(8px); } to { opacity: 1; transform: scale(1) translateY(0); } }

    .modal-head {
      padding: 16px 20px;
      border-bottom: 1px solid #f0eaf8;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      background: #faf8fd;
    }

    .modal-head h2 {
      margin: 0;
      font-size: 17px;
      font-weight: 700;
      color: #271442;
    }

    .modal-sub {
      margin: 3px 0 0;
      font-size: 12px;
      color: #7a7189;
    }

    .btn-close-modal {
      background: transparent;
      border: none;
      color: #7a7189;
      padding: 5px;
      border-radius: 6px;
      cursor: pointer;
      display: grid;
      place-items: center;
    }

    .btn-close-modal:hover {
      background: #f0eaf8;
      color: #271442;
    }

    .btn-close-modal svg {
      width: 17px;
      height: 17px;
    }

    .modal-form-content {
      padding: 18px 20px;
      overflow-y: auto;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .form-fields-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px 14px;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .form-group.span-2 {
      grid-column: span 2;
    }

    .form-group label {
      font-size: 12px;
      font-weight: 600;
      color: #2a1647;
    }

    .req {
      color: #c2527a;
    }

    .form-group input,
    .form-group select,
    .form-group textarea {
      padding: 7.5px 11px;
      border-radius: 8px;
      border: 1.5px solid #ebe5f5;
      background: #fbf9fe;
      font-size: 13px;
      color: #2a2438;
      outline: none;
      font-family: inherit;
    }

    .form-group input:focus,
    .form-group select:focus,
    .form-group textarea:focus {
      background: #ffffff;
      border-color: #6b4fa3;
      box-shadow: 0 0 0 3px rgba(107, 79, 163, 0.12);
    }

    .no-patient-warn {
      padding: 8px 12px;
      background: #fff1f2;
      border: 1px solid #ffe4e6;
      border-radius: 8px;
      color: #be123c;
      font-size: 12px;
    }

    .modal-alert-error {
      padding: 8px 12px;
      background: #ffe4e6;
      border: 1px solid #fecdd3;
      border-radius: 8px;
      color: #9f1239;
      font-size: 12px;
    }

    .modal-footer-actions {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      padding-top: 12px;
      border-top: 1px solid #f0eaf8;
      margin-top: 6px;
    }

    .btn-cancel-modal {
      padding: 7.5px 16px;
      border-radius: 999px;
      border: 1px solid #d8cde9;
      background: #ffffff;
      color: #554869;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }

    .btn-submit-modal {
      padding: 7.5px 20px;
      border-radius: 999px;
      border: none;
      background: #361759;
      color: #ffffff;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(54, 23, 89, 0.25);
    }

    .btn-submit-modal:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .modal-success-box {
      padding: 30px 20px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
    }

    .success-icon-badge {
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: #dcfce7;
      color: #15803d;
      font-size: 22px;
      font-weight: 700;
      display: grid;
      place-items: center;
    }

    /* ========================================================
       MODAL: APPOINTMENT DETAIL CARD (Matches Mockups Exactly)
       ======================================================== */
    .detail-modal-card {
      background: #ffffff;
      border-radius: 20px;
      padding: 0;
      max-width: 450px;
      width: 100%;
      box-shadow: 0 20px 45px rgba(39, 20, 66, 0.2), 0 2px 8px rgba(0, 0, 0, 0.04);
      border: 1px solid #ede3f7;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      animation: scaleInCard 0.18s cubic-bezier(0.16, 1, 0.3, 1);
    }

    @keyframes scaleInCard {
      from {
        opacity: 0;
        transform: scale(0.96) translateY(6px);
      }
      to {
        opacity: 1;
        transform: scale(1) translateY(0);
      }
    }

    .detail-card-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      padding: 20px 24px;
      background: linear-gradient(135deg, #fbf8fe 0%, #f3ecfc 100%);
      border-bottom: 1px solid #ede3f7;
    }

    .detail-head-left {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }

    .detail-head-icon {
      width: 40px;
      height: 40px;
      border-radius: 12px;
      background: #ede3f7;
      color: #5b21b6;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }

    .detail-head-icon svg {
      width: 19px;
      height: 19px;
    }

    .detail-head-info {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .detail-patient-name {
      margin: 0;
      font-size: 18px;
      font-weight: 800;
      color: #271442;
      line-height: 1.25;
      letter-spacing: -0.01em;
    }

    .detail-datetime-sub {
      margin: 3px 0 0;
      font-size: 13px;
      color: #6b4fa3;
      font-weight: 500;
    }

    .btn-detail-x {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: #7a6a91;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      padding: 0;
      flex-shrink: 0;
      transition: background 0.15s ease, color 0.15s ease;
    }

    .btn-detail-x svg {
      width: 17px;
      height: 17px;
    }

    .btn-detail-x:hover {
      background: #e9ddf8;
      color: #271442;
    }

    .detail-card-body {
      display: flex;
      flex-direction: column;
      padding: 18px 24px 20px;
    }

    .detail-field-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 11px 0;
      border-bottom: 1px dashed #efe8f8;
    }

    .detail-field-label {
      font-size: 14px;
      font-weight: 500;
      color: #7b7189;
    }

    .detail-field-val {
      font-size: 14px;
      font-weight: 600;
      color: #271442;
      text-align: right;
    }

    /* Status Pill & Popover Menu */
    .status-pill-wrapper {
      position: relative;
    }

    .status-badge-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 14px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 600;
      border: none;
      cursor: pointer;
      transition: all 0.15s ease;
      user-select: none;
    }

    .status-badge-pill:hover {
      filter: brightness(0.96);
      transform: translateY(-0.5px);
    }

    .status-badge-pill .chevron-micro {
      width: 12px;
      height: 12px;
      opacity: 0.7;
    }

    /* 5 Status Colors matching the screenshots: */
    .pill-scheduled {
      background: #e0f2fe;
      color: #0284c7;
    }

    .pill-confirmed {
      background: #ede9fe;
      color: #6d28d9;
    }

    .pill-cancelled {
      background: #fee2e2;
      color: #dc2626;
    }

    .pill-completed {
      background: #d1fae5;
      color: #059669;
    }

    .pill-requested {
      background: #fef3c7;
      color: #b45309;
    }

    /* Dropdown popover to change status */
    .status-dropdown-menu {
      position: absolute;
      top: calc(100% + 6px);
      right: 0;
      background: #ffffff;
      border-radius: 14px;
      box-shadow: 0 12px 30px rgba(39, 20, 66, 0.18), 0 2px 6px rgba(0, 0, 0, 0.05);
      border: 1px solid #ebe5f5;
      padding: 6px;
      min-width: 165px;
      z-index: 50;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .status-dropdown-title {
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #8e859b;
      padding: 6px 10px 4px;
    }

    .status-dropdown-item {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      padding: 7px 10px;
      border-radius: 8px;
      border: none;
      background: transparent;
      cursor: pointer;
      font-size: 13px;
      font-weight: 500;
      color: #271442;
      text-align: left;
      transition: background 0.12s ease;
    }

    .status-dropdown-item:hover {
      background: #f4f0fa;
    }

    .status-dropdown-item.is-active {
      background: #ede9fe;
      font-weight: 600;
      color: #6d28d9;
    }

    .status-dot-bullet {
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }

    .bullet-scheduled { background: #0284c7; }
    .bullet-confirmed { background: #6d28d9; }
    .bullet-cancelled { background: #dc2626; }
    .bullet-completed { background: #059669; }
    .bullet-requested { background: #b45309; }

    .check-icon-svg {
      width: 14px;
      height: 14px;
      margin-left: auto;
      stroke: #6d28d9;
    }

    /* Reason block */
    .detail-reason-block {
      margin-top: 14px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .detail-reason-box {
      background: #faf7fe;
      border: 1px solid #e9ddf8;
      border-radius: 12px;
      padding: 12px 14px;
      font-size: 13.5px;
      color: #271442;
      font-weight: 400;
      line-height: 1.45;
      min-height: 44px;
      display: flex;
      align-items: center;
      word-break: break-word;
    }

    /* Bottom Footer Actions */
    .detail-modal-footer {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 16px 24px;
      background: #faf7fc;
      border-top: 1px solid #ede3f7;
    }

    .btn-detail-cancel {
      flex: 1;
      padding: 10px 16px;
      border-radius: 10px;
      border: 1px solid #dcd3eb;
      background: #ffffff;
      color: #493b5e;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .btn-detail-cancel:hover {
      background: #f4eefb;
      border-color: #6b4fa3;
    }

    .btn-detail-complete-purple {
      flex: 1.3;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      padding: 10px 16px;
      background: #5b21b6;
      color: #ffffff;
      border: none;
      border-radius: 10px;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(91, 33, 182, 0.25);
      transition: background 0.15s ease, transform 0.1s ease;
    }

    .btn-detail-complete-purple svg {
      width: 16px;
      height: 16px;
    }

    .btn-detail-complete-purple:hover:not(:disabled) {
      background: #4c1d95;
      transform: translateY(-1px);
    }

    .btn-detail-complete-purple:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    .btn-detail-close-solid:active {
      transform: scale(0.99);
    }

    .appt-chip.is-cancelled {
      opacity: 0.55;
      background: #f3f4f6 !important;
      border: 1px dashed #d1d5db !important;
      color: #9ca3af !important;
      text-decoration: none !important;
    }
    .appt-chip.is-cancelled .chip-dot {
      background: #9ca3af !important;
    }
    .appt-chip.is-cancelled .chip-time,
    .appt-chip.is-cancelled .chip-name {
      color: #9ca3af !important;
      text-decoration: none !important;
    }

    .appt-chip.is-completed {
      border-left: 3px solid #059669 !important;
      background: #ecfdf5 !important;
    }
    .appt-chip.is-completed .chip-dot {
      background: #059669 !important;
    }
    .line-through,
    .appt-chip.is-completed .chip-name {
      text-decoration: line-through !important;
      text-decoration-color: #059669 !important;
      text-decoration-thickness: 1.5px !important;
    }

    @media (max-width: 900px) {
      .weekday-settings-grid {
        grid-template-columns: 1fr;
      }
      .col-header, .cal-cell {
        min-height: 70px;
        padding: 4px;
      }
    }
  `,
})
export class AppointmentList implements OnInit {
  private svc = inject(AppointmentsService);
  private patientsSvc = inject(PatientsService);
  private auth = inject(AuthService);
  private fb = inject(NonNullableFormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private notifSvc = inject(NotificationsService);

  // Authenticated Midwife Name & Initials
  readonly midwifeName = computed(() => {
    return this.auth.userFullName() || 'Licensed Midwife';
  });

  readonly midwifeInitials = computed(() => {
    return this.auth.userInitials() || 'MW';
  });

  readonly today = todayIso();
  readonly appointmentTypes = APPOINTMENT_TYPES;

  // View state
  readonly viewMode = signal<'month' | 'week'>('month');
  readonly availTab = signal<'settings' | 'slots'>('slots');
  readonly activeDate = signal<Date>(new Date());

  readonly allDaySlots = [
    '08:00', '08:30', '09:00', '09:30',
    '10:00', '10:30', '11:00', '11:30',
    '12:00', '12:30', '13:00', '13:30',
    '14:00', '14:30', '15:00', '15:30',
    '16:00', '16:30',
  ];

  // Request Booking modal state (Mockups 2, 3, 4)
  readonly showRequestBookingModal = signal(false);
  readonly requestBookingTime = signal('08:00');
  requestBookingPatientId = '';
  requestBookingType = 'Prenatal';
  readonly submittingRequestBooking = signal(false);
  readonly requestBookingError = signal('');

  // Data signals
  readonly allAppointments = signal<Appointment[]>([]);
  readonly patientsList = signal<Patient[]>([]);
  readonly blockedDates = signal<BlockedDate[]>([]);
  readonly weeklyHours = signal<WeekDaySetting[]>([
    { dayName: 'Sunday', dayIndex: 0, enabled: false, startTime: '08:00 AM', endTime: '05:00 PM', slotDuration: '30 min' },
    { dayName: 'Monday', dayIndex: 1, enabled: false, startTime: '08:00 AM', endTime: '05:00 PM', slotDuration: '30 min' },
    { dayName: 'Tuesday', dayIndex: 2, enabled: false, startTime: '08:00 AM', endTime: '05:00 PM', slotDuration: '30 min' },
    { dayName: 'Wednesday', dayIndex: 3, enabled: false, startTime: '08:00 AM', endTime: '05:00 PM', slotDuration: '30 min' },
    { dayName: 'Thursday', dayIndex: 4, enabled: false, startTime: '08:00 AM', endTime: '05:00 PM', slotDuration: '30 min' },
    { dayName: 'Friday', dayIndex: 5, enabled: false, startTime: '09:00 AM', endTime: '03:00 PM', slotDuration: '30 min' },
    { dayName: 'Saturday', dayIndex: 6, enabled: false, startTime: '08:00 AM', endTime: '05:00 PM', slotDuration: '30 min' },
  ]);

  // Form / modal state
  readonly showScheduleModal = signal(false);
  readonly submittingSchedule = signal(false);
  readonly scheduleError = signal('');
  readonly bookingSuccess = signal(false);
  readonly bookedPatientName = signal('');
  readonly scheduledDate = signal('');
  readonly scheduledTime = signal('');
  readonly showBlockedModal = signal(false);

  // Saving schedule & Conflict Warning state
  readonly savingSchedule = signal(false);
  readonly showConflictModal = signal(false);
  readonly conflictingAppointments = signal<Appointment[]>([]);
  readonly pendingBlockedDate = signal<{ date: string; reason: string } | null>(null);
  readonly confirmingConflictBlock = signal(false);

  // Selected appointment for detail / status update
  readonly selectedAppt = signal<Appointment | null>(null);
  readonly selectedDay = signal<CalendarDay | null>(null);
  readonly actionLoading = signal(false);
  readonly statusMenuOpen = signal(false);

  readonly allStatuses: { id: AppointmentStatus; label: string }[] = [
    { id: 'requested', label: 'Requested' },
    { id: 'scheduled', label: 'Scheduled' },
    { id: 'confirmed', label: 'Confirmed' },
    { id: 'completed', label: 'Completed' },
    { id: 'cancelled', label: 'Cancelled' },
  ];

  // Open slots filter
  readonly selectedSlotDate = signal<string>(todayIso());

  // Blocked dates form
  newBlockedDate = '';
  newBlockedReason = '';

  readonly scheduleForm = this.fb.group({
    patientId: ['', Validators.required],
    type: ['', Validators.required],
    date: [todayIso(), Validators.required],
    time: ['', Validators.required],
    status: ['scheduled' as AppointmentStatus, Validators.required],
    notes: [''],
  });

  // Computed period title (e.g. "October 2026" or "Oct 18 – Oct 24, 2026")
  readonly periodTitle = computed(() => {
    const d = this.activeDate();
    if (this.viewMode() === 'month') {
      return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    }
    // Week view range
    const start = new Date(d);
    start.setDate(start.getDate() - start.getDay());
    const end = new Date(start);
    end.setDate(end.getDate() + 6);

    const startStr = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const endStr = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    return `${startStr} – ${endStr}`;
  });

  // Filtered upcoming counts
  readonly currentMonthAppointments = computed(() => {
    const d = this.activeDate();
    const prefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    return this.allAppointments().filter((a) => a.date.startsWith(prefix) && a.status !== 'cancelled');
  });

  readonly currentWeekAppointments = computed(() => {
    const weekMap = new Set(this.weekDays().map((w) => w.dateIso));
    return this.allAppointments().filter((a) => weekMap.has(a.date) && a.status !== 'cancelled');
  });

  // Calendar days for Month view
  readonly calendarDays = computed<CalendarDay[]>(() => {
    const d = this.activeDate();
    const year = d.getFullYear();
    const month = d.getMonth();

    const firstDayIndex = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();

    const appts = this.allAppointments();
    const apptMap = new Map<string, Appointment[]>();
    for (const a of appts) {
      const list = apptMap.get(a.date) ?? [];
      list.push(a);
      apptMap.set(a.date, list);
    }

    const days: CalendarDay[] = [];
    const pad = (n: number) => String(n).padStart(2, '0');

    // Previous month filler days
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const dayNum = prevMonthDays - i;
      const prevDate = new Date(year, month - 1, dayNum);
      const iso = `${prevDate.getFullYear()}-${pad(prevDate.getMonth() + 1)}-${pad(dayNum)}`;
      days.push({
        dateIso: iso,
        dayNumber: dayNum,
        isCurrentMonth: false,
        isToday: iso === this.today,
        appointments: apptMap.get(iso) ?? [],
      });
    }

    // Current month days
    for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
      const iso = `${year}-${pad(month + 1)}-${pad(dayNum)}`;
      days.push({
        dateIso: iso,
        dayNumber: dayNum,
        isCurrentMonth: true,
        isToday: iso === this.today,
        appointments: apptMap.get(iso) ?? [],
      });
    }

    // Next month filler days to complete grid (up to 35 or 42 cells)
    const totalCells = days.length <= 35 ? 35 : 42;
    let nextDay = 1;
    while (days.length < totalCells) {
      const nextDate = new Date(year, month + 1, nextDay);
      const iso = `${nextDate.getFullYear()}-${pad(nextDate.getMonth() + 1)}-${pad(nextDay)}`;
      days.push({
        dateIso: iso,
        dayNumber: nextDay,
        isCurrentMonth: false,
        isToday: iso === this.today,
        appointments: apptMap.get(iso) ?? [],
      });
      nextDay++;
    }

    return days;
  });

  // 7 days for Week view
  readonly weekDays = computed<CalendarDay[]>(() => {
    const d = this.activeDate();
    const start = new Date(d);
    start.setDate(start.getDate() - start.getDay());

    const appts = this.allAppointments();
    const apptMap = new Map<string, Appointment[]>();
    for (const a of appts) {
      const list = apptMap.get(a.date) ?? [];
      list.push(a);
      apptMap.set(a.date, list);
    }

    const days: CalendarDay[] = [];
    const pad = (n: number) => String(n).padStart(2, '0');

    for (let i = 0; i < 7; i++) {
      const cur = new Date(start);
      cur.setDate(start.getDate() + i);
      const iso = `${cur.getFullYear()}-${pad(cur.getMonth() + 1)}-${pad(cur.getDate())}`;
      days.push({
        dateIso: iso,
        dayNumber: cur.getDate(),
        isCurrentMonth: true,
        isToday: iso === this.today,
        appointments: apptMap.get(iso) ?? [],
      });
    }

    return days;
  });

  // Available dates for open slots dropdown
  readonly availableSlotDates = computed(() => {
    const out: { iso: string; label: string }[] = [];
    const start = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');

    for (let i = 0; i < 14; i++) {
      const cur = new Date(start);
      cur.setDate(start.getDate() + i);
      const iso = `${cur.getFullYear()}-${pad(cur.getMonth() + 1)}-${pad(cur.getDate())}`;
      const dayName = cur.toLocaleDateString('en-US', { weekday: 'short' });
      const monthName = cur.toLocaleDateString('en-US', { month: 'short' });
      const dayNum = cur.getDate();
      const label = i === 0 ? `${dayName}, ${monthName} ${dayNum} (Today)` : `${dayName}, ${monthName} ${dayNum}`;
      out.push({ iso, label });
    }
    return out;
  });

  // All slots displayed for selected date according to working schedule
  readonly slotsForSelectedDate = computed<string[]>(() => {
    const selIso = this.selectedSlotDate();
    if (!selIso) return this.allDaySlots;
    const dayOfWeek = parseIso(selIso).getDay();
    const setting = this.weeklyHours().find((w) => w.dayIndex === dayOfWeek);
    if (!setting || !setting.enabled) {
      return this.allDaySlots;
    }
    const generated = this.generateSlotsFromSetting(setting);
    return generated.length > 0 ? generated : this.allDaySlots;
  });

  generateSlotsFromSetting(setting: WeekDaySetting): string[] {
    const parseTimeStr = (t: string): number => {
      if (!t) return 0;
      const clean = t.trim();
      const isPm = /pm/i.test(clean);
      const isAm = /am/i.test(clean);
      const parts = clean.replace(/[^\d:]/g, '').split(':').map(Number);
      let h = parts[0] || 0;
      const m = parts[1] || 0;
      if (isPm && h < 12) h += 12;
      if (isAm && h === 12) h = 0;
      return h * 60 + m;
    };
    const padMinutes = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

    const startMinutes = parseTimeStr(setting.startTime || '08:00 AM');
    const endMinutes = parseTimeStr(setting.endTime || '05:00 PM');
    const duration = parseInt(setting.slotDuration || '30', 10) || 30;
    const breakStart = setting.breakStart ? parseTimeStr(setting.breakStart) : 12 * 60;
    const breakEnd = setting.breakEnd ? parseTimeStr(setting.breakEnd) : 13 * 60;

    const slots: string[] = [];
    for (let t = startMinutes; t + duration <= endMinutes; t += duration) {
      if (t >= breakStart && t < breakEnd) continue;
      slots.push(padMinutes(t));
    }
    return slots;
  }

  isDateBlocked(dateIso: string): boolean {
    return this.blockedDates().some((b) => b.date === dateIso);
  }

  getBlockedReason(dateIso: string): string {
    const item = this.blockedDates().find((b) => b.date === dateIso);
    return item?.reason || 'Time Off';
  }

  // Open slots computed for selected date
  readonly openSlotsForSelectedDate = computed(() => {
    const selIso = this.selectedSlotDate();
    if (!selIso) return [];

    // Check if day is blocked
    if (this.isDateBlocked(selIso)) return [];

    const dateObj = new Date(selIso);
    const dayOfWeek = dateObj.getDay();
    const setting = this.weeklyHours().find((w) => w.dayIndex === dayOfWeek);
    if (!setting || !setting.enabled) return [];

    const allSlots = this.generateSlotsFromSetting(setting);
    const bookedTimes = new Set(
      this.allAppointments()
        .filter((a) => a.date === selIso && a.status !== 'cancelled')
        .map((a) => a.time),
    );

    return (allSlots.length ? allSlots : this.allDaySlots).filter((time) => !bookedTimes.has(time));
  });

  // Booked appointments for selected slot date
  readonly bookedForSelectedDate = computed(() => {
    const selIso = this.selectedSlotDate();
    return this.allAppointments().filter((a) => a.date === selIso);
  });

  // Available slots for booking in modal
  readonly availableSlotsForBookingDate = computed(() => {
    const date = this.scheduleForm.controls.date.value || this.today;
    const dayOfWeek = parseIso(date).getDay();
    const setting = this.weeklyHours().find((w) => w.dayIndex === dayOfWeek);
    const allSlots = (setting && setting.enabled) ? this.generateSlotsFromSetting(setting) : this.allDaySlots;
    const bookedTimes = new Set(
      this.allAppointments()
        .filter((a) => a.date === date && a.status !== 'cancelled')
        .map((a) => a.time),
    );
    return (allSlots.length ? allSlots : this.allDaySlots).filter((time) => !bookedTimes.has(time));
  });

  async ngOnInit(): Promise<void> {
    await Promise.all([
      this.loadAppointments(),
      this.loadPatients(),
      this.loadAvailability(),
    ]);
    const qp = this.route.snapshot.queryParams;
    if (qp['new'] === 'true' || qp['patient']) {
      this.openScheduleModal(qp['patient']);
    }
  }

  async loadAvailability(): Promise<void> {
    const midwifeUid = auth.currentUser?.uid || this.auth.user()?.uid;
    if (!midwifeUid) return;
    try {
      const avail = await this.svc.getMidwifeAvailability(midwifeUid);
      if (avail.weeklyHours && avail.weeklyHours.length === 7) {
        this.weeklyHours.set(avail.weeklyHours);
      }
      if (avail.blockedDates) {
        this.blockedDates.set(avail.blockedDates);
      }
    } catch (err) {
      console.warn('loadAvailability error:', err);
    }
  }

  async loadAppointments(): Promise<void> {
    try {
      const list = await this.svc.list();
      this.allAppointments.set(list);
    } catch {
      // In case of error
    }
  }

  async loadPatients(): Promise<void> {
    try {
      const list = await this.patientsSvc.list();
      this.patientsList.set(list);
    } catch {
      // In case of error
    }
  }

  // Navigation
  prevPeriod(): void {
    const d = new Date(this.activeDate());
    if (this.viewMode() === 'month') {
      d.setMonth(d.getMonth() - 1);
    } else {
      d.setDate(d.getDate() - 7);
    }
    this.activeDate.set(d);
  }

  nextPeriod(): void {
    const d = new Date(this.activeDate());
    if (this.viewMode() === 'month') {
      d.setMonth(d.getMonth() + 1);
    } else {
      d.setDate(d.getDate() + 7);
    }
    this.activeDate.set(d);
  }

  goToToday(): void {
    this.activeDate.set(new Date());
  }

  // Type styling helpers
  getTypeSlug(type: string): string {
    const t = (type || '').toLowerCase();
    if (t.includes('prenatal')) return 'type-prenatal';
    if (t.includes('postpartum')) return 'type-postpartum';
    if (t.includes('delivery')) return 'type-delivery';
    if (t.includes('consultation')) return 'type-consultation';
    if (t.includes('follow-up') || t.includes('followup')) return 'type-followup';
    if (t.includes('scan')) return 'type-scan';
    if (t.includes('lab')) return 'type-lab';
    return 'type-default';
  }

  formatSlotTime(t: string): string {
    return formatTime(t);
  }

  // Modal open/close
  openScheduleModal(patientId?: string): void {
    this.scheduleForm.reset({
      patientId: patientId || '',
      type: 'Prenatal',
      date: this.today,
      time: this.availableSlotsForBookingDate()[0] || '08:00',
      status: 'scheduled',
      notes: '',
    });
    this.scheduleError.set('');
    this.bookingSuccess.set(false);
    this.showScheduleModal.set(true);
  }

  quickBookSlot(time: string): void {
    this.openRequestBookingModal(time);
  }

  getSlotAppt(time: string): Appointment | undefined {
    const date = this.selectedSlotDate();
    return this.allAppointments().find(
      (a) => a.date === date && a.time === time && a.status !== 'cancelled'
    );
  }

  isSlotOpen(time: string): boolean {
    return !this.getSlotAppt(time);
  }

  getSlotEndTime(time: string): string {
    const [h, m] = time.split(':').map(Number);
    const total = h * 60 + m + 30;
    const endH = String(Math.floor(total / 60)).padStart(2, '0');
    const endM = String(total % 60).padStart(2, '0');
    return `${endH}:${endM}`;
  }

  getRequestBookingSubtitle(): string {
    const dateIso = this.selectedSlotDate();
    const time = this.requestBookingTime();
    if (!time) return '';
    const d = parseIso(dateIso);
    const weekday = d.toLocaleDateString('en-US', { weekday: 'short' });
    const month = d.toLocaleDateString('en-US', { month: 'short' });
    const day = d.getDate();
    const endTime = this.getSlotEndTime(time);
    return `${weekday}, ${month} ${day} · ${time}–${endTime}`;
  }

  openRequestBookingModal(time: string): void {
    this.requestBookingTime.set(time);
    this.requestBookingPatientId = '';
    this.requestBookingType = 'Prenatal';
    this.requestBookingError.set('');
    this.showRequestBookingModal.set(true);
  }

  closeRequestBookingModal(): void {
    this.showRequestBookingModal.set(false);
    this.requestBookingError.set('');
  }

  async submitRequestBooking(): Promise<void> {
    if (!this.requestBookingPatientId) {
      this.requestBookingError.set('Please select a patient.');
      return;
    }
    const patient = this.patientsList().find((p) => p.id === this.requestBookingPatientId);
    if (!patient) {
      this.requestBookingError.set('Selected patient could not be found.');
      return;
    }
    this.submittingRequestBooking.set(true);
    this.requestBookingError.set('');
    try {
      const time = this.requestBookingTime();
      const date = this.selectedSlotDate();
      await this.svc.book({
        patientId: patient.id,
        patientName: patient.fullName,
        date,
        time,
        type: this.requestBookingType,
        status: 'scheduled',
        notes: `${this.requestBookingType} consultation`,
      });
      await this.loadAppointments();
      this.closeRequestBookingModal();
    } catch (err: any) {
      if (err?.message === 'slot-taken') {
        this.requestBookingError.set('This time slot has already been booked. Please choose another.');
      } else {
        this.requestBookingError.set(err?.message || 'Could not submit request. Please try again.');
      }
    } finally {
      this.submittingRequestBooking.set(false);
    }
  }

  openBookedSlotDetail(time: string): void {
    const appt = this.getSlotAppt(time);
    if (appt) {
      this.openDetailModal(appt);
    }
  }

  closeScheduleModal(): void {
    this.showScheduleModal.set(false);
    if (this.route.snapshot.queryParams['new'] || this.route.snapshot.queryParams['patient']) {
      void this.router.navigate([], { queryParams: {}, replaceUrl: true });
    }
  }

  openDetailModal(appt: Appointment): void {
    this.selectedAppt.set(appt);
    this.statusMenuOpen.set(false);
  }

  closeDetailModal(): void {
    this.selectedAppt.set(null);
    this.statusMenuOpen.set(false);
  }

  openDayAppointmentsModal(day: CalendarDay): void {
    this.selectedDay.set(day);
  }

  closeDayAppointmentsModal(): void {
    this.selectedDay.set(null);
  }

  toggleStatusMenu(): void {
    this.statusMenuOpen.update((v) => !v);
  }

  closeStatusMenu(): void {
    this.statusMenuOpen.set(false);
  }

  getStatusLabel(status: AppointmentStatus): string {
    switch (status) {
      case 'requested': return 'Requested';
      case 'scheduled': return 'Scheduled';
      case 'confirmed': return 'Confirmed';
      case 'completed': return 'Completed';
      case 'cancelled': return 'Cancelled';
      default: return 'Scheduled';
    }
  }

  async changeAppointmentStatus(a: Appointment, newStatus: AppointmentStatus): Promise<void> {
    if (a.status === newStatus) {
      this.statusMenuOpen.set(false);
      return;
    }
    this.actionLoading.set(true);
    const updated: Appointment = {
      ...a,
      status: newStatus,
      completedAt: newStatus === 'completed' ? new Date().toISOString() : a.completedAt,
      cancelledAt: newStatus === 'cancelled' ? new Date().toISOString() : a.cancelledAt,
    };
    // Instant real-time UI update:
    this.allAppointments.update((list) => list.map((item) => (item.id === a.id ? updated : item)));
    this.selectedAppt.set(updated);
    this.selectedDay.update((d) => {
      if (!d) return null;
      return {
        ...d,
        appointments: d.appointments.map((item) => (item.id === a.id ? updated : item)),
      };
    });
    this.statusMenuOpen.set(false);

    try {
      await this.svc.setStatus(a.id, newStatus);
      await this.loadAppointments();
    } catch (err: any) {
      alert(this.svc.errorMessage(err));
      await this.loadAppointments();
    } finally {
      this.actionLoading.set(false);
    }
  }

  onDateChanged(): void {
    const slots = this.availableSlotsForBookingDate();
    if (slots.length > 0 && !slots.includes(this.scheduleForm.controls.time.value)) {
      this.scheduleForm.controls.time.setValue(slots[0]);
    }
  }

  isSchedBad(ctrl: keyof typeof this.scheduleForm.controls): boolean {
    const c = this.scheduleForm.controls[ctrl];
    return c.invalid && (c.touched || c.dirty);
  }

  async submitSchedule(): Promise<void> {
    if (this.scheduleForm.invalid) {
      this.scheduleForm.markAllAsTouched();
      this.scheduleError.set('Please select patient, visit type, date, and time slot.');
      return;
    }

    const val = this.scheduleForm.getRawValue();
    const patient = this.patientsList().find((p) => p.id === val.patientId);
    if (!patient) {
      this.scheduleError.set('Selected patient could not be found.');
      return;
    }

    this.submittingSchedule.set(true);
    this.scheduleError.set('');

    try {
      await this.svc.book({
        patientId: patient.id,
        patientName: patient.fullName,
        date: val.date,
        time: val.time,
        type: val.type,
        status: val.status,
        notes: val.notes.trim(),
      });

      this.bookedPatientName.set(patient.fullName);
      this.scheduledDate.set(val.date);
      this.scheduledTime.set(val.time);
      this.bookingSuccess.set(true);
      await this.loadAppointments();
    } catch (e: any) {
      if (e?.message === 'slot-taken') {
        this.scheduleError.set('This time slot has already been booked. Please choose another time.');
      } else {
        this.scheduleError.set(e?.message || 'Could not schedule appointment. Please try again.');
      }
    } finally {
      this.submittingSchedule.set(false);
    }
  }

  // Update appointment status
  async markComplete(a: Appointment): Promise<void> {
    await this.changeAppointmentStatus(a, 'completed');
    this.closeDetailModal();
  }

  async markCancel(a: Appointment): Promise<void> {
    await this.changeAppointmentStatus(a, 'cancelled');
    this.closeDetailModal();
  }

  // Availability actions
  async saveWeeklySchedule(): Promise<void> {
    const midwifeUid = auth.currentUser?.uid || this.auth.user()?.uid;
    if (!midwifeUid) {
      alert('Authentication error: midwife UID not found.');
      return;
    }
    this.savingSchedule.set(true);
    try {
      await this.svc.saveMidwifeAvailability(midwifeUid, {
        weeklyHours: this.weeklyHours(),
        midwifeName: this.midwifeName(),
      });
      alert('Weekly working hours schedule saved successfully.');
    } catch (e: any) {
      alert('Failed to save schedule: ' + (e?.message || e));
    } finally {
      this.savingSchedule.set(false);
    }
  }

  // Blocked Dates & Pop-up Modal actions
  openBlockedModal(): void {
    this.showBlockedModal.set(true);
  }

  closeBlockedModal(): void {
    this.showBlockedModal.set(false);
  }

  async addBlockedDate(): Promise<void> {
    if (!this.newBlockedDate) {
      // If no date was entered in the inline row, open the pop-out modal!
      this.openBlockedModal();
      return;
    }
    await this.requestBlockDate(this.newBlockedDate, this.newBlockedReason || 'Time off');
  }

  async submitBlockedModal(): Promise<void> {
    if (!this.newBlockedDate) return;
    const d = this.newBlockedDate;
    const r = this.newBlockedReason || 'Time off';
    this.closeBlockedModal();
    await this.requestBlockDate(d, r);
  }

  async requestBlockDate(date: string, reason: string): Promise<void> {
    const midwifeUid = auth.currentUser?.uid || this.auth.user()?.uid;
    if (!midwifeUid) return;

    // Check for conflicting appointments on that date
    try {
      const conflicts = await this.svc.checkExistingAppointmentsOnDate(midwifeUid, date);
      if (conflicts.length > 0) {
        this.pendingBlockedDate.set({ date, reason });
        this.conflictingAppointments.set(conflicts);
        this.showConflictModal.set(true);
        return;
      }
    } catch (e) {
      console.warn('checkExistingAppointmentsOnDate failed:', e);
    }

    // No conflicts, persist directly to Firestore
    await this.confirmSaveBlockedDate(midwifeUid, date, reason);
  }

  async confirmBlockWithConflicts(): Promise<void> {
    const pending = this.pendingBlockedDate();
    const midwifeUid = auth.currentUser?.uid || this.auth.user()?.uid;
    if (!pending || !midwifeUid) return;

    this.confirmingConflictBlock.set(true);
    try {
      // Notify affected patients via portal notifications
      for (const appt of this.conflictingAppointments()) {
        if (appt.patientId) {
          await this.notifSvc.createNotification({
            title: 'Appointment Notice: Clinic Date Blocked',
            message: `Your appointment on ${appt.date} at ${formatTime(appt.time)} has been affected because the clinic/midwife is unavailable (${pending.reason}). Please reschedule your appointment in the Patient Portal.`,
            type: 'appointment',
            route: '/patient/portal',
            targetUserId: appt.patientId,
            targetRole: 'patient',
            patientUid: appt.patientId,
            patientName: appt.patientName,
          });
        }
      }

      await this.confirmSaveBlockedDate(midwifeUid, pending.date, pending.reason);
      this.showConflictModal.set(false);
      this.pendingBlockedDate.set(null);
      this.conflictingAppointments.set([]);
    } catch (err: any) {
      alert('Failed to block date: ' + (err?.message || err));
    } finally {
      this.confirmingConflictBlock.set(false);
    }
  }

  cancelConflictBlock(): void {
    this.showConflictModal.set(false);
    this.pendingBlockedDate.set(null);
    this.conflictingAppointments.set([]);
  }

  private async confirmSaveBlockedDate(midwifeUid: string, date: string, reason: string): Promise<void> {
    try {
      await this.svc.addBlockedDate(midwifeUid, date, reason);
      const list = [...this.blockedDates()];
      if (!list.some((b) => b.date === date)) {
        list.push({ date, reason });
        list.sort((a, b) => a.date.localeCompare(b.date));
        this.blockedDates.set(list);
      }
      this.newBlockedDate = '';
      this.newBlockedReason = '';
    } catch (err: any) {
      alert('Failed to save blocked date: ' + (err?.message || err));
    }
  }

  async removeBlockedDate(date: string): Promise<void> {
    const midwifeUid = auth.currentUser?.uid || this.auth.user()?.uid;
    if (!midwifeUid) return;
    try {
      await this.svc.removeBlockedDate(midwifeUid, date);
      this.blockedDates.update((list) => list.filter((b) => b.date !== date));
    } catch (err: any) {
      alert('Failed to remove blocked date: ' + (err?.message || err));
    }
  }
}