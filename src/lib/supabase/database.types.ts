
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"after_data": Json | null,"before_data": Json | null,"created_at": string,"group_id": string,"id": number,"record_id": string | null,"table_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"after_data"?: Json | null,"before_data"?: Json | null,"created_at"?: string,"group_id": string,"id"?: never,"record_id"?: string | null,"table_name": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"after_data"?: Json | null,"before_data"?: Json | null,"created_at"?: string,"group_id"?: string,"id"?: never,"record_id"?: string | null,"table_name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"betting_pairs": {
                  Row: {
                    "bet_amount_paise": number,"created_at": string,"group_id": string,"id": string,"match_id": string,"pairing_number": number,"player_a_id": string,"player_b_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bet_amount_paise": number,"created_at"?: string,"group_id": string,"id"?: string,"match_id": string,"pairing_number": number,"player_a_id": string,"player_b_id": string
                  }
                  Update: {
                    "bet_amount_paise"?: number,"created_at"?: string,"group_id"?: string,"id"?: string,"match_id"?: string,"pairing_number"?: number,"player_a_id"?: string,"player_b_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "betting_pairs_group_id_match_id_fkey"
      columns: ["group_id","match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "betting_pairs_group_id_player_a_id_fkey"
      columns: ["group_id","player_a_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "betting_pairs_group_id_player_b_id_fkey"
      columns: ["group_id","player_b_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["group_id","id"]
    }
                  ]
                },"court_payments": {
                  Row: {
                    "amount_paise": number,"created_at": string,"from_player_id": string,"group_id": string,"id": string,"paid_at": string,"session_id": string,"to_player_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"created_at"?: string,"from_player_id": string,"group_id": string,"id"?: string,"paid_at"?: string,"session_id": string,"to_player_id": string
                  }
                  Update: {
                    "amount_paise"?: number,"created_at"?: string,"from_player_id"?: string,"group_id"?: string,"id"?: string,"paid_at"?: string,"session_id"?: string,"to_player_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "court_payments_group_id_from_player_id_fkey"
      columns: ["group_id","from_player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "court_payments_group_id_session_id_fkey"
      columns: ["group_id","session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "court_payments_group_id_to_player_id_fkey"
      columns: ["group_id","to_player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["group_id","id"]
    }
                  ]
                },"financial_transactions": {
                  Row: {
                    "amount_paise": number,"betting_pair_id": string,"created_at": string,"from_player_id": string,"group_id": string,"id": string,"match_id": string,"session_id": string,"to_player_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"betting_pair_id": string,"created_at"?: string,"from_player_id": string,"group_id": string,"id"?: string,"match_id": string,"session_id": string,"to_player_id": string
                  }
                  Update: {
                    "amount_paise"?: number,"betting_pair_id"?: string,"created_at"?: string,"from_player_id"?: string,"group_id"?: string,"id"?: string,"match_id"?: string,"session_id"?: string,"to_player_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "financial_transactions_group_id_betting_pair_id_fkey"
      columns: ["group_id","betting_pair_id"]
isOneToOne: false
      referencedRelation: "betting_pairs"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "financial_transactions_group_id_from_player_id_fkey"
      columns: ["group_id","from_player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "financial_transactions_group_id_match_id_fkey"
      columns: ["group_id","match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "financial_transactions_group_id_session_id_fkey"
      columns: ["group_id","session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "financial_transactions_group_id_to_player_id_fkey"
      columns: ["group_id","to_player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["group_id","id"]
    }
                  ]
                },"group_members": {
                  Row: {
                    "created_at": string,"group_id": string,"role": Database["public"]['Enums']["group_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"group_id": string,"role"?: Database["public"]['Enums']["group_role"],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"group_id"?: string,"role"?: Database["public"]['Enums']["group_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_members_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"groups": {
                  Row: {
                    "created_at": string,"id": string,"invite_code": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"invite_code"?: string,"name": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"invite_code"?: string,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"match_players": {
                  Row: {
                    "created_at": string,"group_id": string,"match_id": string,"player_id": string,"team": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"group_id": string,"match_id": string,"player_id": string,"team": string
                  }
                  Update: {
                    "created_at"?: string,"group_id"?: string,"match_id"?: string,"player_id"?: string,"team"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "match_players_group_id_match_id_fkey"
      columns: ["group_id","match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "match_players_group_id_player_id_fkey"
      columns: ["group_id","player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["group_id","id"]
    }
                  ]
                },"matches": {
                  Row: {
                    "created_at": string,"game_scores": NonNullable<Json>,"group_id": string,"id": string,"match_number": number,"session_id": string,"status": Database["public"]['Enums']["match_status"],"updated_at": string,"winning_team": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"game_scores"?: NonNullable<Json>,"group_id": string,"id"?: string,"match_number": number,"session_id": string,"status"?: Database["public"]['Enums']["match_status"],"updated_at"?: string,"winning_team"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"game_scores"?: NonNullable<Json>,"group_id"?: string,"id"?: string,"match_number"?: number,"session_id"?: string,"status"?: Database["public"]['Enums']["match_status"],"updated_at"?: string,"winning_team"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "matches_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_group_id_session_id_fkey"
      columns: ["group_id","session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["group_id","id"]
    }
                  ]
                },"players": {
                  Row: {
                    "created_at": string,"group_id": string,"id": string,"is_active": boolean,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"group_id": string,"id"?: string,"is_active"?: boolean,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"group_id"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "players_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"session_players": {
                  Row: {
                    "court_share_paise": number,"created_at": string,"group_id": string,"player_id": string,"session_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "court_share_paise"?: number,"created_at"?: string,"group_id": string,"player_id": string,"session_id": string
                  }
                  Update: {
                    "court_share_paise"?: number,"created_at"?: string,"group_id"?: string,"player_id"?: string,"session_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_players_group_id_player_id_fkey"
      columns: ["group_id","player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "session_players_group_id_session_id_fkey"
      columns: ["group_id","session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["group_id","id"]
    }
                  ]
                },"sessions": {
                  Row: {
                    "booked_by_player_id": string,"court_cost_paise": number,"created_at": string,"default_bet_paise": number,"draft_betting_pairs": NonNullable<Json>,"draft_team_a_player_ids": (string)[],"draft_team_b_player_ids": (string)[],"end_time": string,"group_id": string,"id": string,"last_match_format": string,"name": string,"players_confirmed": boolean,"session_date": string,"start_time": string,"status": Database["public"]['Enums']["session_status"],"summary_code": string,"updated_at": string,"workflow_step": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booked_by_player_id": string,"court_cost_paise"?: number,"created_at"?: string,"default_bet_paise"?: number,"draft_betting_pairs"?: NonNullable<Json>,"draft_team_a_player_ids"?: (string)[],"draft_team_b_player_ids"?: (string)[],"end_time": string,"group_id": string,"id"?: string,"last_match_format"?: string,"name"?: string,"players_confirmed"?: boolean,"session_date": string,"start_time": string,"status"?: Database["public"]['Enums']["session_status"],"summary_code"?: string,"updated_at"?: string,"workflow_step"?: string
                  }
                  Update: {
                    "booked_by_player_id"?: string,"court_cost_paise"?: number,"created_at"?: string,"default_bet_paise"?: number,"draft_betting_pairs"?: NonNullable<Json>,"draft_team_a_player_ids"?: (string)[],"draft_team_b_player_ids"?: (string)[],"end_time"?: string,"group_id"?: string,"id"?: string,"last_match_format"?: string,"name"?: string,"players_confirmed"?: boolean,"session_date"?: string,"start_time"?: string,"status"?: Database["public"]['Enums']["session_status"],"summary_code"?: string,"updated_at"?: string,"workflow_step"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sessions_group_id_booked_by_player_id_fkey"
      columns: ["group_id","booked_by_player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "sessions_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"settlements": {
                  Row: {
                    "amount_paise": number,"created_at": string,"from_player_id": string,"group_id": string,"id": string,"paid_at": string,"settlement_type": string,"to_player_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"created_at"?: string,"from_player_id": string,"group_id": string,"id"?: string,"paid_at"?: string,"settlement_type": string,"to_player_id": string
                  }
                  Update: {
                    "amount_paise"?: number,"created_at"?: string,"from_player_id"?: string,"group_id"?: string,"id"?: string,"paid_at"?: string,"settlement_type"?: string,"to_player_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "settlements_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "settlements_group_id_from_player_id_fkey"
      columns: ["group_id","from_player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["group_id","id"]
    },{
      foreignKeyName: "settlements_group_id_to_player_id_fkey"
      columns: ["group_id","to_player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["group_id","id"]
    }
                  ]
                }
          }
          Views: {
            "player_match_combos": {
                  Row: {
                    "group_id": string,"losses": number | null,"matches_played": number | null,"other_player_id": string,"player_id": string,"relation_type": string | null,"wins": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "matches_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "can_manage_group":
{ Args: { "target_group_id": string }; Returns: boolean
                           },
"can_view_group":
{ Args: { "target_group_id": string }; Returns: boolean
                           },
"create_group_with_owner":
{ Args: { "p_name": string }; Returns: {
              "id": string,"invite_code": string,"name": string,"role": Database["public"]['Enums']["group_role"]
            }[]
                           },
"create_settlement":
{ Args: { "p_amount": number,"p_from": string,"p_group_id": string,"p_id": string,"p_session_id": string,"p_to": string,"p_type": string }; Returns: {
              "amount_paise": number,
"created_at": string,
"from_player_id": string,
"group_id": string,
"id": string,
"paid_at": string,
"settlement_type": string,
"to_player_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "settlements"
        isOneToOne: true
        isSetofReturn: false
      } },
"delete_match_record":
{ Args: { "p_group_id": string,"p_match_id": string }; Returns: undefined
                           },
"delete_session_summary":
{ Args: { "p_group_id": string,"p_session_id": string }; Returns: (string)[]
                           },
"ensure_user_workspace":
{ Args: { "p_default_name"?: string }; Returns: {
              "created_at": string,"id": string,"invite_code": string,"name": string,"role": Database["public"]['Enums']["group_role"]
            }[]
                           },
"get_my_groups":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"id": string,"invite_code": string,"name": string,"role": Database["public"]['Enums']["group_role"]
            }[]
                           },
"get_player_balances":
{ Args: { "p_group_id": string,"p_session_id"?: string,"p_type"?: string }; Returns: {
              "balance_paise": number,"player_id": string
            }[]
                           },
"get_session_summary_by_code":
{ Args: { "p_code": string }; Returns: Json
                           },
"is_group_organizer":
{ Args: { "target_group_id": string }; Returns: boolean
                           },
"refresh_court_shares":
{ Args: { "target_session_id": string }; Returns: undefined
                           },
"save_match_result":
{ Args: { "p_betting_pairs": Json,"p_game_scores"?: Json,"p_group_id": string,"p_match_id": string,"p_match_number": number,"p_session_id": string,"p_status": Database["public"]['Enums']["match_status"],"p_team_a": (string)[],"p_team_b": (string)[],"p_winning_team": string }; Returns: string
                           }
          }
          Enums: {
            "group_role": "organizer"|"recorder"|"viewer","match_status": "in_progress"|"completed"|"abandoned","session_status": "scheduled"|"active"|"completed"|"cancelled"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "group_role": ["organizer", "recorder", "viewer"],"match_status": ["in_progress", "completed", "abandoned"],"session_status": ["scheduled", "active", "completed", "cancelled"]
          }
        }
} as const
