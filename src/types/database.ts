export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "17.2";
  };
  public: {
    Tables: {
      account_invites: {
        Row: {
          created_at: string;
          expires_at: string;
          invited_email: string;
          member_id: number;
          token_hash: string;
        };
        Insert: {
          created_at?: string;
          expires_at: string;
          invited_email: string;
          member_id: number;
          token_hash: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          invited_email?: string;
          member_id?: number;
          token_hash?: string;
        };
        Relationships: [];
      };
      ai_usage_logs: {
        Row: {
          created_at: string;
          id: number;
          model: string;
          output_tokens: number;
          prompt_tokens: number;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          id?: never;
          model: string;
          output_tokens?: number;
          prompt_tokens?: number;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          id?: never;
          model?: string;
          output_tokens?: number;
          prompt_tokens?: number;
          user_id?: string | null;
        };
        Relationships: [];
      };
      cars: {
        Row: {
          accent_color: string;
          avatar_path: string;
          created_at: string;
          current_km: number;
          engine_spec: string;
          fuel_type: string;
          id: number;
          license_plate: string;
          make: string;
          model: string;
          nickname: string;
          notes: string;
          oil_spec: string;
          owner_slot: string;
          power_hp: number | null;
          service_interval_km: number;
          service_interval_months: number;
          tire_size: string;
          updated_at: string;
          vin: string;
          year: number | null;
        };
        Insert: {
          accent_color?: string;
          avatar_path?: string;
          created_at?: string;
          current_km?: number;
          engine_spec?: string;
          fuel_type?: string;
          id?: never;
          license_plate?: string;
          make?: string;
          model?: string;
          nickname: string;
          notes?: string;
          oil_spec?: string;
          owner_slot: string;
          power_hp?: number | null;
          service_interval_km?: number;
          service_interval_months?: number;
          tire_size?: string;
          updated_at?: string;
          vin?: string;
          year?: number | null;
        };
        Update: {
          accent_color?: string;
          avatar_path?: string;
          created_at?: string;
          current_km?: number;
          engine_spec?: string;
          fuel_type?: string;
          id?: never;
          license_plate?: string;
          make?: string;
          model?: string;
          nickname?: string;
          notes?: string;
          oil_spec?: string;
          owner_slot?: string;
          power_hp?: number | null;
          service_interval_km?: number;
          service_interval_months?: number;
          tire_size?: string;
          updated_at?: string;
          vin?: string;
          year?: number | null;
        };
        Relationships: [];
      };
      compliance_items: {
        Row: {
          car_id: number;
          cost_amount: number;
          created_at: string;
          currency: string;
          document_id: number | null;
          expires_at: string;
          extracted_text: string;
          id: number;
          is_active: boolean;
          item_type: string;
          notes: string;
          odometer_km: number | null;
          policy_or_series: string;
          provider: string;
          title: string;
          updated_at: string;
          valid_from: string | null;
        };
        Insert: {
          car_id: number;
          cost_amount?: number;
          created_at?: string;
          currency?: string;
          document_id?: number | null;
          expires_at: string;
          extracted_text?: string;
          id?: never;
          is_active?: boolean;
          item_type: string;
          notes?: string;
          odometer_km?: number | null;
          policy_or_series?: string;
          provider?: string;
          title: string;
          updated_at?: string;
          valid_from?: string | null;
        };
        Update: {
          car_id?: number;
          cost_amount?: number;
          created_at?: string;
          currency?: string;
          document_id?: number | null;
          expires_at?: string;
          extracted_text?: string;
          id?: never;
          is_active?: boolean;
          item_type?: string;
          notes?: string;
          odometer_km?: number | null;
          policy_or_series?: string;
          provider?: string;
          title?: string;
          updated_at?: string;
          valid_from?: string | null;
        };
        Relationships: [];
      };
      documents: {
        Row: {
          ai_extracted: NonNullable<Json>;
          car_id: number | null;
          created_at: string;
          doc_category: string;
          file_name: string;
          file_size_bytes: number | null;
          id: number;
          mime_type: string;
          storage_path: string;
          uploaded_by: string | null;
        };
        Insert: {
          ai_extracted?: NonNullable<Json>;
          car_id?: number | null;
          created_at?: string;
          doc_category: string;
          file_name: string;
          file_size_bytes?: number | null;
          id?: never;
          mime_type: string;
          storage_path: string;
          uploaded_by?: string | null;
        };
        Update: {
          ai_extracted?: NonNullable<Json>;
          car_id?: number | null;
          created_at?: string;
          doc_category?: string;
          file_name?: string;
          file_size_bytes?: number | null;
          id?: never;
          mime_type?: string;
          storage_path?: string;
          uploaded_by?: string | null;
        };
        Relationships: [];
      };
      family_members: {
        Row: {
          created_at: string;
          default_car_id: number | null;
          display_name: string;
          id: number;
          invited_email: string | null;
          notify_days_before: number[];
          notify_email: boolean;
          role_label: string;
          slot_key: string;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          default_car_id?: number | null;
          display_name: string;
          id?: never;
          invited_email?: string | null;
          notify_days_before?: number[];
          notify_email?: boolean;
          role_label: string;
          slot_key: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          default_car_id?: number | null;
          display_name?: string;
          id?: never;
          invited_email?: string | null;
          notify_days_before?: number[];
          notify_email?: boolean;
          role_label?: string;
          slot_key?: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      notification_logs: {
        Row: {
          execution_id: string | null;
          id: number;
          milestone_days: number;
          recipient_email: string;
          sent_at: string;
          target_id: number;
          target_kind: string;
        };
        Insert: {
          execution_id?: string | null;
          id?: never;
          milestone_days: number;
          recipient_email: string;
          sent_at?: string;
          target_id: number;
          target_kind: string;
        };
        Update: {
          execution_id?: string | null;
          id?: never;
          milestone_days?: number;
          recipient_email?: string;
          sent_at?: string;
          target_id?: number;
          target_kind?: string;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          auth: string;
          created_at: string;
          endpoint: string;
          id: number;
          member_id: number | null;
          p256dh: string;
          updated_at: string;
          user_agent: string;
          user_id: string;
        };
        Insert: {
          auth: string;
          created_at?: string;
          endpoint: string;
          id?: never;
          member_id?: number | null;
          p256dh: string;
          updated_at?: string;
          user_agent?: string;
          user_id: string;
        };
        Update: {
          auth?: string;
          created_at?: string;
          endpoint?: string;
          id?: never;
          member_id?: number | null;
          p256dh?: string;
          updated_at?: string;
          user_agent?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      service_records: {
        Row: {
          car_id: number;
          created_at: string;
          currency: string;
          document_id: number | null;
          extracted_text: string;
          id: number;
          invoice_number: string;
          line_items: NonNullable<Json>;
          next_due_date: string | null;
          next_due_km: number | null;
          notes: string;
          odometer_km: number;
          service_date: string;
          service_type: string;
          title: string;
          total_cost: number;
          updated_at: string;
          workshop_name: string;
        };
        Insert: {
          car_id: number;
          created_at?: string;
          currency?: string;
          document_id?: number | null;
          extracted_text?: string;
          id?: never;
          invoice_number?: string;
          line_items?: NonNullable<Json>;
          next_due_date?: string | null;
          next_due_km?: number | null;
          notes?: string;
          odometer_km?: number;
          service_date?: string;
          service_type?: string;
          title: string;
          total_cost?: number;
          updated_at?: string;
          workshop_name?: string;
        };
        Update: {
          car_id?: number;
          created_at?: string;
          currency?: string;
          document_id?: number | null;
          extracted_text?: string;
          id?: never;
          invoice_number?: string;
          line_items?: NonNullable<Json>;
          next_due_date?: string | null;
          next_due_km?: number | null;
          notes?: string;
          odometer_km?: number;
          service_date?: string;
          service_type?: string;
          title?: string;
          total_cost?: number;
          updated_at?: string;
          workshop_name?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      claim_my_family_slot: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type CarRow = Database["public"]["Tables"]["cars"]["Row"];
export type FamilyMemberRow = Database["public"]["Tables"]["family_members"]["Row"];
export type ComplianceItemRow = Database["public"]["Tables"]["compliance_items"]["Row"];
export type ServiceRecordRow = Database["public"]["Tables"]["service_records"]["Row"];

export interface ServiceLineItem {
  name: string;
  part_code?: string;
  qty?: number;
  unit_price?: number;
  total?: number;
  category?: "part" | "fluid" | "labor" | "other";
}

export type ComplianceType =
  | "itp"
  | "rca"
  | "casco"
  | "rovinieta"
  | "extinguisher"
  | "medical_kit"
  | "tax"
  | "other";

export type ServiceCategory =
  | "scheduled"
  | "brakes"
  | "tires"
  | "suspension"
  | "timing"
  | "battery_electrical"
  | "body_paint"
  | "repair"
  | "other";

export interface ExtractedDocumentDraft {
  record_kind: "compliance" | "service";
  doc_category:
    | "itp"
    | "rca"
    | "casco"
    | "rovinieta"
    | "road_kit"
    | "service_invoice"
    | "registration"
    | "other";
  matched_car_id: number | null;
  match_reason: string;
  detected_vin: string;
  detected_plate: string;
  detected_make_model: string;
  odometer_km: number | null;
  cost_amount: number;
  currency: "RON" | "EUR" | "USD";
  compliance_type: ComplianceType;
  title: string;
  provider: string;
  policy_or_series: string;
  valid_from: string | null;
  expires_at: string | null;
  service_date: string | null;
  service_type: ServiceCategory;
  workshop_name: string;
  invoice_number: string;
  line_items: ServiceLineItem[];
  next_due_km: number | null;
  next_due_date: string | null;
  notes: string;
  extracted_text: string;
  confidence: number;
}
