import type {
  StaffCommissionPlan,
  StaffEventPresale,
  StaffEventTable,
  StaffGroup,
  StaffMember,
} from './staff';

export type ReverseTaskCategory = 'lista_pr' | 'compito' | 'avviso';
export type ReverseTaskPriority = 'bassa' | 'normale' | 'alta';
export type ReverseTaskStatus = 'da_fare' | 'in_corso' | 'completato' | 'respinto';
export type ReverseAuditStatus = 'none' | 'pending' | 'verified' | 'rejected';

export interface ReverseReferent {
  id: string;
  user_id: string | null;
  staff_member_id: string | null;
  display_name: string;
  email: string;
  color: string;
  assigned_venue_ids: string[];
  audit_sample_rate: number;
  is_active: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ReverseLoginProfile {
  id: string;
  promoter_id: string; // 'ref:<uuid>'
  display_name: string;
  email: string;
  color: string;
}

export interface ReverseTask {
  id: string;
  title: string;
  description: string;
  category: ReverseTaskCategory;
  assigned_referent_id: string | null;
  event_id: string | null;
  due_date: string | null;
  priority: ReverseTaskPriority;
  status: ReverseTaskStatus;
  referent_notes: string;
  completed_by_referent_id: string | null;
  completed_at: string | null;
  audit_status: ReverseAuditStatus;
  admin_notes: string;
  audited_at?: string | null;
  created_by: 'lollo_app' | 'antigravity';
  created_at: string;
  updated_at: string;
}

export interface ReferentVenue {
  id: string;
  name: string;
  color: string;
}

export interface ReferentReverseEvent {
  id: string;
  title: string;
  event_date: string;
  venue_id: string | null;
  venue_name: string;
  reverse_presales_qty: number;
  reverse_tables_count: number;
  reverse_table_px: number;
  reverse_total_people: number;
  active_prs_count: number;
}

export interface ReferentLeaderboardPeer {
  id: string;
  display_name: string;
  color: string;
  assigned_venue_ids: string[];
  has_member: boolean;
  is_me: boolean;
}

export interface ReferentLeaderboardStat {
  referent_id: string;
  event_id: string;
  venue_id: string | null;
  event_date: string;
  presales_qty: number;
  tables_count: number;
  table_px: number;
  total_people: number;
}

export interface ReferentPortalProfile {
  id: string;
  display_name: string;
  email: string;
  color: string;
  staff_member_id: string | null;
  assigned_venue_ids: string[];
  is_active: boolean;
}

export interface ReferentPortalData {
  profile: ReferentPortalProfile;
  venues: ReferentVenue[];
  reverse_events: ReferentReverseEvent[];
  my_staff_group: StaffGroup | null;
  my_member: StaffMember | null;
  my_plan: StaffCommissionPlan | null;
  my_presales: StaffEventPresale[];
  my_tables: StaffEventTable[];
  referents: ReferentLeaderboardPeer[];
  leaderboard_stats: ReferentLeaderboardStat[];
  tasks: ReverseTask[];
}
