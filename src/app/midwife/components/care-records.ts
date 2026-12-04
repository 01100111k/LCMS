import { CommonModule, DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { Patient, PatientsService } from '../../core/patients.service';
import { CareRecord, CareRecordType, RecordsService } from '../../core/records.service';

@Component({
  selector: 'app-care-records',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe],
  template: `
    <div class="records-page-wrap">
      <!-- Top Action Header -->
      <div class="records-header">
        <div>
          <h1>Care Records</h1>
          <p class="subtitle">
            Clinical documentation for Consultation, Follow-up, First Trimester Scan, and Lab Test visits.
          </p>
        </div>
        <button type="button" class="btn-add-record" (click)="openAddModal()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
            <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
          </svg>
          <span>Add Care Record</span>
        </button>
      </div>

      <!-- Filter & Search Bar -->
      <div class="filter-bar">
        <div class="search-box">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input
            type="text"
            placeholder="Search mother's name, attending midwife, complaint, or findings..."
            [ngModel]="searchQuery()"
            (ngModelChange)="searchQuery.set($event)"
          />
        </div>
        <div class="filter-controls">
          <select [ngModel]="typeFilter()" (ngModelChange)="typeFilter.set($event)" class="filter-select">
            <option value="ALL">All Care Types</option>
            <option value="Consultation">Consultation</option>
            <option value="Follow-up">Follow-up</option>
            <option value="First Trimester Scan">First Trimester Scan</option>
            <option value="Lab Test">Lab Test</option>
          </select>
        </div>
      </div>

      <!-- Records Table -->
      <div class="table-container">
        @if (loading()) {
          <div class="loading-box">Loading care records...</div>
        } @else {
          <table class="records-table">
            <thead>
              <tr>
                <th>VISIT DATE &amp; TYPE</th>
                <th>MOTHER'S NAME</th>
                <th>VITALS</th>
                <th>COMPLAINT / SUMMARY</th>
                <th>CLINICAL FINDINGS</th>
                <th style="text-align: right;">ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              @for (r of filteredRecords(); track r.id) {
                <tr>
                  <td>
                    <div class="date-cell">
                      <strong>{{ r.visitDate | date:'MMM d, y' }}</strong>
                      <span class="type-pill" [ngClass]="getTypeClass(r.recordType)">{{ r.recordType }}</span>
                    </div>
                  </td>
                  <td>
                    <div class="patient-cell">
                      <strong>{{ r.patientName }}</strong>
                      <span class="mw-sub">Midwife: {{ r.attendingMidwife }}</span>
                    </div>
                  </td>
                  <td>
                    <div class="vitals-cell">
                      <span class="bp-val">{{ r.bloodPressure || '—' }}</span>
                      @if (r.weightKg) {
                        <span class="wt-sub">{{ r.weightKg }} kg</span>
                      }
                    </div>
                  </td>
                  <td>
                    <div class="summary-cell">
                      <span>{{ r.chiefComplaint || r.labOrScanSummary || 'Routine clinical care' }}</span>
                    </div>
                  </td>
                  <td>
                    <div class="findings-cell">
                      <span>{{ r.findings }}</span>
                      @if (r.recommendations) {
                        <span class="rec-sub">Plan: {{ r.recommendations }}</span>
                      }
                    </div>
                  </td>
                  <td style="text-align: right;">
                    <div class="row-actions">
                      <button type="button" class="btn-row-action btn-view" (click)="openViewModal(r)" title="View Care Record">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                      </button>
                      <button type="button" class="btn-row-action btn-edit" (click)="openEditModal(r)" title="Edit Care Record">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                      </button>
                      <button type="button" class="btn-row-action btn-archive" (click)="confirmArchive(r)" title="Archive Care Record">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg>
                      </button>
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="6" class="empty-cell">
                    No care records found for Consultation, Follow-up, First Trimester Scan, or Lab Test visits.
                  </td>
                </tr>
              }
            </tbody>
          </table>
        }
      </div>

      <!-- Toast Feedback -->
      @if (toastMsg()) {
        <div class="toast-banner">{{ toastMsg() }}</div>
      }

      <!-- ADD / EDIT CARE RECORD MODAL -->
      @if (showFormModal()) {
        <div class="modal-backdrop" (click)="closeFormModal()">
          <div class="modal-card modal-lg" (click)="$event.stopPropagation()">
            <div class="modal-head">
              <div>
                <h3>{{ editingRecordId() ? 'Edit Care Record' : 'Record Clinical Care Visit' }}</h3>
                <p class="modal-sub">Document Consultation, Follow-up, First Trimester Scan, or Lab Test findings.</p>
              </div>
              <button type="button" class="btn-close" (click)="closeFormModal()">&times;</button>
            </div>

            <form (ngSubmit)="submitCareRecord()" class="modal-body-form">
              @if (formError()) {
                <div class="form-error">{{ formError() }}</div>
              }

              <div class="form-grid-2">
                <div class="form-group">
                  <label>Patient *</label>
                  <select [(ngModel)]="formPatientId" name="formPatientId" [disabled]="!!editingRecordId()" required>
                    <option value="">Select mother...</option>
                    @for (p of patientsList(); track p.id) {
                      <option [value]="p.id">{{ p.fullName }}</option>
                    }
                  </select>
                </div>

                <div class="form-group">
                  <label>Care Type *</label>
                  <select [(ngModel)]="formRecordType" name="formRecordType" required>
                    <option value="Consultation">Consultation</option>
                    <option value="Follow-up">Follow-up</option>
                    <option value="First Trimester Scan">First Trimester Scan</option>
                    <option value="Lab Test">Lab Test</option>
                  </select>
                </div>
              </div>

              <div class="form-grid-2">
                <div class="form-group">
                  <label>Visit Date *</label>
                  <input type="date" [(ngModel)]="formVisitDate" name="formVisitDate" required />
                </div>
                <div class="form-group">
                  <label>Attending Midwife *</label>
                  <input type="text" [(ngModel)]="formMidwife" name="formMidwife" placeholder="Midwife Name, RM" required />
                </div>
              </div>

              <div class="form-grid-2">
                <div class="form-group">
                  <label>Blood Pressure</label>
                  <input type="text" [(ngModel)]="formBloodPressure" name="formBloodPressure" placeholder="e.g. 110/70" />
                </div>
                <div class="form-group">
                  <label>Weight (kg)</label>
                  <input type="number" step="0.1" [(ngModel)]="formWeightKg" name="formWeightKg" placeholder="e.g. 58.5" />
                </div>
              </div>

              <div class="form-group">
                <label>Chief Complaint / Reason for Visit</label>
                <input type="text" [(ngModel)]="formComplaint" name="formComplaint" placeholder="e.g. Routine 12-week ultrasound scan, CBC lab review, or follow-up check" />
              </div>

              <div class="form-group">
                <label>Clinical Findings *</label>
                <textarea rows="3" [(ngModel)]="formFindings" name="formFindings" placeholder="Enter assessment, clinical findings, or observations..." required></textarea>
              </div>

              <div class="form-group">
                <label>Lab / Scan Results Summary</label>
                <textarea rows="2" [(ngModel)]="formLabSummary" name="formLabSummary" placeholder="e.g. Hemoglobin 12.1 g/dL, CRL consistent with 11w3d, normal FHR..."></textarea>
              </div>

              <div class="form-grid-2">
                <div class="form-group">
                  <label>Recommendations / Care Plan</label>
                  <input type="text" [(ngModel)]="formRecommendations" name="formRecommendations" placeholder="e.g. Continue iron + folic acid daily" />
                </div>
                <div class="form-group">
                  <label>Next Follow-up Date</label>
                  <input type="date" [(ngModel)]="formNextFollowUp" name="formNextFollowUp" />
                </div>
              </div>

              <div class="modal-foot">
                <button type="button" class="btn-cancel" (click)="closeFormModal()" [disabled]="saving()">Cancel</button>
                <button type="submit" class="btn-save" [disabled]="saving()">
                  {{ saving() ? 'Saving...' : (editingRecordId() ? 'Update Care Record' : 'Save Care Record') }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }

      <!-- VIEW CARE RECORD MODAL -->
      @if (viewingRecord(); as r) {
        <div class="modal-backdrop" (click)="viewingRecord.set(null)">
          <div class="modal-card modal-lg" (click)="$event.stopPropagation()">
            <div class="modal-head">
              <div>
                <h3>{{ r.recordType }} Record</h3>
                <p class="modal-sub">Mother: {{ r.patientName }} &middot; {{ r.visitDate | date:'fullDate' }}</p>
              </div>
              <button type="button" class="btn-close" (click)="viewingRecord.set(null)">&times;</button>
            </div>

            <div class="view-body">
              <div class="view-summary-grid">
                <div class="summary-box">
                  <span class="lbl">CARE TYPE</span>
                  <span class="type-pill" [ngClass]="getTypeClass(r.recordType)">{{ r.recordType }}</span>
                </div>
                <div class="summary-box">
                  <span class="lbl">BLOOD PRESSURE</span>
                  <strong>{{ r.bloodPressure || 'Not recorded' }}</strong>
                </div>
                <div class="summary-box">
                  <span class="lbl">WEIGHT</span>
                  <strong>{{ r.weightKg ? (r.weightKg + ' kg') : 'Not recorded' }}</strong>
                </div>
                <div class="summary-box">
                  <span class="lbl">ATTENDING MIDWIFE</span>
                  <strong>{{ r.attendingMidwife }}</strong>
                </div>
              </div>

              @if (r.chiefComplaint) {
                <div class="view-section">
                  <h4>Chief Complaint / Reason</h4>
                  <p>{{ r.chiefComplaint }}</p>
                </div>
              }

              <div class="view-section">
                <h4>Clinical Findings</h4>
                <p>{{ r.findings }}</p>
              </div>

              @if (r.labOrScanSummary) {
                <div class="view-section">
                  <h4>Lab / Scan Results Summary</h4>
                  <p>{{ r.labOrScanSummary }}</p>
                </div>
              }

              @if (r.recommendations || r.nextFollowUpDate) {
                <div class="view-section">
                  <h4>Recommendations &amp; Follow-up</h4>
                  <p>{{ r.recommendations || 'Standard care plan' }}</p>
                  @if (r.nextFollowUpDate) {
                    <span class="followup-tag">Next Follow-up: {{ r.nextFollowUpDate | date:'mediumDate' }}</span>
                  }
                </div>
              }

              <div class="modal-foot">
                <button type="button" class="btn-cancel" (click)="viewingRecord.set(null)">Close</button>
                <button type="button" class="btn-save" (click)="openEditModal(r); viewingRecord.set(null)">Edit Record</button>
              </div>
            </div>
          </div>
        </div>
      }

      <!-- ARCHIVE CONFIRMATION MODAL -->
      @if (archivingRecord(); as r) {
        <div class="modal-backdrop" (click)="archivingRecord.set(null)">
          <div class="modal-card modal-confirm-card" (click)="$event.stopPropagation()">
            <div class="confirm-modal-header">
              <div class="confirm-icon-box">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/>
                </svg>
              </div>
              <div>
                <h3>Archive Care Record</h3>
                <p class="confirm-modal-sub">Safely moves this clinical visit record to archived records.</p>
              </div>
            </div>

            <div class="confirm-modal-body">
              <p>Are you sure you want to archive the <strong>{{ r.recordType }}</strong> record for <strong>{{ r.patientName }}</strong>?</p>
              <div class="confirm-record-preview">
                <div class="preview-chip"><span>Visit Date:</span> <strong>{{ r.visitDate | date:'mediumDate' }}</strong></div>
                <div class="preview-chip"><span>Care Type:</span> <strong>{{ r.recordType }}</strong></div>
                <div class="preview-chip"><span>Attending Midwife:</span> <strong>{{ r.attendingMidwife }}</strong></div>
              </div>
            </div>

            <div class="confirm-modal-footer">
              <button type="button" class="btn-confirm-cancel" (click)="archivingRecord.set(null)" [disabled]="archivingBusy()">Cancel</button>
              <button type="button" class="btn-confirm-archive" (click)="executeArchive()" [disabled]="archivingBusy()">
                {{ archivingBusy() ? 'Archiving...' : 'Archive Record' }}
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    .records-page-wrap {
      padding: 24px;
      max-width: 1280px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .records-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
    }

    .records-header h1 {
      margin: 0;
      font-size: 24px;
      font-weight: 800;
      color: #271442;
    }

    .subtitle {
      margin: 4px 0 0;
      font-size: 13.5px;
      color: #6f6285;
    }

    .btn-add-record {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 10px 18px;
      border: none;
      border-radius: 999px;
      background: #361759;
      color: #ffffff;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      box-shadow: 0 4px 14px rgba(54, 23, 89, 0.25);
      transition: background 0.15s, transform 0.1s;
    }

    .btn-add-record:hover {
      background: #4b217b;
      transform: translateY(-1px);
    }

    .btn-add-record svg {
      width: 16px;
      height: 16px;
    }

    .filter-bar {
      display: flex;
      gap: 12px;
      align-items: center;
      flex-wrap: wrap;
    }

    .search-box {
      flex: 1;
      min-width: 240px;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 14px;
      border-radius: 12px;
      background: #ffffff;
      border: 1px solid #e6def3;
    }

    .search-box svg {
      width: 16px;
      height: 16px;
      color: #84749c;
      flex-shrink: 0;
    }

    .search-box input {
      border: none;
      outline: none;
      width: 100%;
      font-size: 13.5px;
      color: #271442;
      background: transparent;
    }

    .filter-select {
      padding: 10px 14px;
      border-radius: 12px;
      border: 1px solid #e6def3;
      background: #ffffff;
      font-size: 13.5px;
      font-weight: 600;
      color: #35164f;
      outline: none;
      cursor: pointer;
    }

    .table-container {
      background: #ffffff;
      border-radius: 16px;
      border: 1px solid #ece4f6;
      overflow-x: auto;
      box-shadow: 0 4px 16px rgba(39, 20, 66, 0.04);
    }

    .loading-box {
      padding: 40px;
      text-align: center;
      color: #7a7189;
      font-size: 14px;
    }

    .records-table {
      width: 100%;
      border-collapse: collapse;
      min-width: 880px;
    }

    .records-table th {
      text-align: left;
      padding: 14px 16px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.05em;
      color: #7a7189;
      background: #fbf9fe;
      border-bottom: 1px solid #efe8f8;
    }

    .records-table td {
      padding: 14px 16px;
      font-size: 13px;
      color: #271442;
      border-bottom: 1px solid #f4effa;
      vertical-align: top;
    }

    .date-cell, .patient-cell, .vitals-cell, .summary-cell, .findings-cell {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .mw-sub, .wt-sub, .rec-sub {
      font-size: 11.5px;
      color: #7a7189;
    }

    .bp-val {
      font-weight: 600;
    }

    .type-pill {
      display: inline-flex;
      width: fit-content;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
    }

    .type-consultation { background: #cffafe; color: #0e7490; }
    .type-followup { background: #dcfce7; color: #15803d; }
    .type-scan { background: #dbeafe; color: #1d4ed8; }
    .type-lab { background: #fef3c7; color: #b45309; }

    .row-actions {
      display: inline-flex;
      gap: 6px;
      justify-content: flex-end;
    }

    .btn-row-action {
      width: 32px;
      height: 32px;
      border-radius: 8px;
      border: 1px solid #e6def3;
      background: #ffffff;
      color: #4a3b60;
      display: grid;
      place-items: center;
      cursor: pointer;
      transition: all 0.15s;
    }

    .btn-row-action svg {
      width: 15px;
      height: 15px;
    }

    .btn-row-action.btn-view:hover {
      background: #f3e8ff;
      color: #5b21b6;
      border-color: #d8b4fe;
    }

    .btn-row-action.btn-edit:hover {
      background: #ede9fe;
      color: #6d28d9;
      border-color: #c4b5fd;
    }

    .btn-row-action.btn-archive:hover {
      background: #fee2e2;
      color: #dc2626;
      border-color: #fca5a5;
    }

    .empty-cell {
      padding: 40px 20px;
      text-align: center;
      color: #7a7189;
    }

    .toast-banner {
      position: fixed;
      bottom: 24px;
      right: 24px;
      background: #271442;
      color: #ffffff;
      padding: 12px 18px;
      border-radius: 12px;
      font-size: 13.5px;
      font-weight: 600;
      box-shadow: 0 10px 25px rgba(20, 8, 35, 0.3);
      z-index: 1200;
    }

    /* Modals */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 7, 25, 0.55);
      backdrop-filter: blur(4px);
      z-index: 1000;
      display: grid;
      place-items: center;
      padding: 16px;
    }

    .modal-card {
      background: #ffffff;
      border-radius: 18px;
      width: 100%;
      max-width: 640px;
      max-height: 90vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-shadow: 0 20px 50px rgba(20, 8, 35, 0.25);
    }

    .modal-head {
      padding: 18px 22px;
      background: linear-gradient(135deg, #fbf8fe 0%, #f3ecfc 100%);
      border-bottom: 1px solid #ebe5f5;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
    }

    .modal-head h3 {
      margin: 0;
      font-size: 17.5px;
      font-weight: 800;
      color: #271442;
    }

    .modal-sub {
      margin: 3px 0 0;
      font-size: 12.5px;
      color: #6b4fa3;
    }

    .btn-close {
      background: none;
      border: none;
      font-size: 22px;
      line-height: 1;
      color: #7a7189;
      cursor: pointer;
    }

    .modal-body-form, .view-body {
      padding: 20px 22px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .form-grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .form-group label {
      font-size: 12px;
      font-weight: 600;
      color: #4a3b60;
    }

    .form-group input, .form-group select, .form-group textarea {
      padding: 9px 12px;
      border-radius: 10px;
      border: 1px solid #dcd3eb;
      font-size: 13.5px;
      color: #271442;
      font-family: inherit;
      outline: none;
    }

    .form-group input:focus, .form-group select:focus, .form-group textarea:focus {
      border-color: #6b21a8;
      box-shadow: 0 0 0 3px rgba(107, 33, 168, 0.12);
    }

    .form-error {
      background: #fee2e2;
      color: #991b1b;
      padding: 10px 14px;
      border-radius: 10px;
      font-size: 13px;
    }

    .modal-foot {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      padding-top: 8px;
    }

    .btn-cancel {
      padding: 9px 16px;
      border-radius: 10px;
      border: 1px solid #dcd3eb;
      background: #ffffff;
      color: #4a3b60;
      font-weight: 600;
      font-size: 13px;
      cursor: pointer;
    }

    .btn-save {
      padding: 9px 18px;
      border-radius: 10px;
      border: none;
      background: #5b21b6;
      color: #ffffff;
      font-weight: 600;
      font-size: 13px;
      cursor: pointer;
    }

    .view-summary-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 12px;
      padding: 14px;
      background: #faf7fe;
      border: 1px solid #e9ddf8;
      border-radius: 12px;
    }

    .summary-box {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .summary-box .lbl {
      font-size: 10.5px;
      font-weight: 700;
      color: #7a7189;
      letter-spacing: 0.04em;
    }

    .view-section h4 {
      margin: 0 0 4px;
      font-size: 13px;
      font-weight: 700;
      color: #4a3b60;
    }

    .view-section p {
      margin: 0;
      font-size: 13.5px;
      color: #271442;
      line-height: 1.5;
    }

    .followup-tag {
      display: inline-block;
      margin-top: 6px;
      padding: 3px 10px;
      border-radius: 999px;
      background: #f3e8ff;
      color: #6b21a8;
      font-size: 12px;
      font-weight: 600;
    }

    /* Archive Modal */
    .modal-confirm-card {
      max-width: 500px;
      border: 1px solid #ede3f7;
    }

    .confirm-modal-header {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 20px 24px;
      background: linear-gradient(135deg, #fbf8fe 0%, #f4edfb 100%);
      border-bottom: 1px solid #ede3f7;
    }

    .confirm-icon-box {
      width: 44px;
      height: 44px;
      border-radius: 12px;
      background: #ede3f7;
      color: #5b21b6;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }

    .confirm-icon-box svg {
      width: 22px;
      height: 22px;
    }

    .confirm-modal-header h3 {
      margin: 0;
      font-size: 17.5px;
      font-weight: 800;
      color: #271442;
    }

    .confirm-modal-sub {
      margin: 3px 0 0;
      font-size: 12.5px;
      color: #6b4fa3;
    }

    .confirm-modal-body {
      padding: 20px 24px !important;
      text-align: left !important;
      align-items: stretch !important;
      gap: 14px !important;
    }

    .confirm-modal-body p {
      margin: 0;
      font-size: 14px;
      color: #35254d;
    }

    .confirm-record-preview {
      width: 100%;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px 14px;
      background: #faf7fe;
      border: 1px solid #e9ddf8;
      border-radius: 12px;
    }

    .preview-chip {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      font-size: 13px;
      color: #6b5b84;
    }

    .preview-chip strong {
      color: #271442;
      text-align: right;
    }

    .confirm-modal-footer {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      padding: 16px 24px;
      background: #faf7fc;
      border-top: 1px solid #ede3f7;
    }

    .btn-confirm-cancel {
      padding: 9px 16px;
      border-radius: 10px;
      border: 1px solid #ded3eb;
      background: #ffffff;
      color: #493b5e;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }

    .btn-confirm-archive {
      padding: 9px 18px;
      border-radius: 10px;
      border: none;
      background: #5b21b6;
      color: #ffffff;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
  `],
})
export class CareRecords implements OnInit {
  private recordsSvc = inject(RecordsService);
  private patientsSvc = inject(PatientsService);
  private auth = inject(AuthService);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly archivingBusy = signal(false);
  readonly records = signal<CareRecord[]>([]);
  readonly patientsList = signal<Patient[]>([]);
  readonly searchQuery = signal('');
  readonly typeFilter = signal<'ALL' | CareRecordType>('ALL');
  readonly toastMsg = signal('');

  readonly showFormModal = signal(false);
  readonly editingRecordId = signal<string | null>(null);
  readonly viewingRecord = signal<CareRecord | null>(null);
  readonly archivingRecord = signal<CareRecord | null>(null);
  readonly formError = signal('');

  formPatientId = '';
  formRecordType: CareRecordType = 'Consultation';
  formVisitDate = new Date().toISOString().split('T')[0];
  formMidwife = '';
  formBloodPressure = '';
  formWeightKg: number | null = null;
  formComplaint = '';
  formFindings = '';
  formLabSummary = '';
  formRecommendations = '';
  formNextFollowUp = '';

  readonly filteredRecords = computed(() => {
    const q = this.searchQuery().toLowerCase().trim();
    const t = this.typeFilter();
    return this.records().filter((r) => {
      if (t !== 'ALL' && r.recordType !== t) return false;
      if (q) {
        const hay = `${r.patientName} ${r.attendingMidwife} ${r.chiefComplaint || ''} ${r.findings} ${r.labOrScanSummary || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  });

  async ngOnInit(): Promise<void> {
    await this.loadData();
  }

  async loadData(): Promise<void> {
    this.loading.set(true);
    try {
      const [recs, pats] = await Promise.all([
        this.recordsSvc.listCareRecords(),
        this.patientsSvc.list(),
      ]);
      this.records.set(recs);
      this.patientsList.set(pats);
    } finally {
      this.loading.set(false);
    }
  }

  getTypeClass(t: CareRecordType): string {
    switch (t) {
      case 'Consultation': return 'type-consultation';
      case 'Follow-up': return 'type-followup';
      case 'First Trimester Scan': return 'type-scan';
      case 'Lab Test': return 'type-lab';
    }
  }

  openAddModal(): void {
    this.editingRecordId.set(null);
    this.formError.set('');
    this.formPatientId = '';
    this.formRecordType = 'Consultation';
    this.formVisitDate = new Date().toISOString().split('T')[0];
    this.formMidwife = this.auth.userFullName() || 'Midwife';
    this.formBloodPressure = '';
    this.formWeightKg = null;
    this.formComplaint = '';
    this.formFindings = '';
    this.formLabSummary = '';
    this.formRecommendations = '';
    this.formNextFollowUp = '';
    this.showFormModal.set(true);
  }

  openEditModal(r: CareRecord): void {
    this.editingRecordId.set(r.id || null);
    this.formError.set('');
    this.formPatientId = r.patientId;
    this.formRecordType = r.recordType;
    this.formVisitDate = r.visitDate;
    this.formMidwife = r.attendingMidwife;
    this.formBloodPressure = r.bloodPressure || '';
    this.formWeightKg = r.weightKg ?? null;
    this.formComplaint = r.chiefComplaint || '';
    this.formFindings = r.findings;
    this.formLabSummary = r.labOrScanSummary || '';
    this.formRecommendations = r.recommendations || '';
    this.formNextFollowUp = r.nextFollowUpDate || '';
    this.showFormModal.set(true);
  }

  closeFormModal(): void {
    if (this.saving()) return;
    this.showFormModal.set(false);
    this.editingRecordId.set(null);
  }

  openViewModal(r: CareRecord): void {
    this.viewingRecord.set(r);
  }

  confirmArchive(r: CareRecord): void {
    this.archivingRecord.set(r);
  }

  async executeArchive(): Promise<void> {
    const r = this.archivingRecord();
    if (!r?.id) return;
    this.archivingBusy.set(true);
    try {
      await this.recordsSvc.archiveCareRecord(r.id);
      this.records.update((list) => list.filter((item) => item.id !== r.id));
      this.archivingRecord.set(null);
      this.triggerToast('Care record archived.');
    } finally {
      this.archivingBusy.set(false);
    }
  }

  async submitCareRecord(): Promise<void> {
    this.formError.set('');
    if (!this.formPatientId || !this.formVisitDate || !this.formFindings.trim() || !this.formMidwife.trim()) {
      this.formError.set('Please complete all required fields.');
      return;
    }

    const pat = this.patientsList().find((p) => p.id === this.formPatientId);
    const patientName = pat?.fullName || 'Patient';
    const payload: Omit<CareRecord, 'id' | 'createdAt'> = {
      patientId: this.formPatientId,
      patientName,
      recordType: this.formRecordType,
      visitDate: this.formVisitDate,
      attendingMidwife: this.formMidwife.trim(),
      bloodPressure: this.formBloodPressure.trim() || undefined,
      weightKg: this.formWeightKg ?? undefined,
      chiefComplaint: this.formComplaint.trim() || undefined,
      findings: this.formFindings.trim(),
      labOrScanSummary: this.formLabSummary.trim() || undefined,
      recommendations: this.formRecommendations.trim() || undefined,
      nextFollowUpDate: this.formNextFollowUp || undefined,
      assignedMidwifeId: pat?.assignedMidwifeId || undefined,
    };

    this.saving.set(true);
    try {
      const editId = this.editingRecordId();
      if (editId) {
        await this.recordsSvc.updateCareRecord(editId, payload);
        this.triggerToast('Care record updated.');
      } else {
        await this.recordsSvc.addCareRecord(payload);
        this.triggerToast('Care record added.');
      }
      this.showFormModal.set(false);
      this.editingRecordId.set(null);
      await this.loadData();
    } catch (err: any) {
      this.formError.set(err?.message || 'Failed to save care record.');
    } finally {
      this.saving.set(false);
    }
  }

  private triggerToast(msg: string): void {
    this.toastMsg.set(msg);
    setTimeout(() => {
      if (this.toastMsg() === msg) this.toastMsg.set('');
    }, 3500);
  }
}
