import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { TranslatedText as Text } from "@/components/TranslatedText";
import { supabase } from "@/lib/supabase";
import { theme } from "@/lib/theme";

type Pool = { id: string; title: string; question: string; expires_at: string | null };
type Option = { id: string; label: string; sort_order: number };

export function PoolVotePopup({ blocked = false }: { blocked?: boolean }) {
  const [pool, setPool] = useState<Pool | null>(null);
  const [options, setOptions] = useState<Option[]>([]);
  const [selected, setSelected] = useState("");
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    if (blocked || loaded.current || !supabase) return;
    loaded.current = true;
    let active = true;
    const load = async () => {
      setLoading(true);
      const { data: auth } = await supabase!.auth.getUser();
      if (!auth.user) { setLoading(false); return; }
      const { data: pools, error: poolError } = await supabase!
        .from("player_pools").select("id,title,question,expires_at")
        .eq("status", "published").order("created_at", { ascending: false }).limit(20);
      if (!active || poolError || !pools?.length) { setLoading(false); return; }
      const activePools = (pools as Pool[]).filter(item => !item.expires_at || new Date(item.expires_at).getTime() > Date.now());
      if (!activePools.length) { setLoading(false); return; }
      const { data: ownVotes, error: voteError } = await supabase!
        .from("player_pool_votes").select("pool_id").eq("user_id", auth.user.id)
        .in("pool_id", activePools.map(item => item.id));
      if (!active || voteError) { setLoading(false); return; }
      const voted = new Set((ownVotes ?? []).map(item => item.pool_id));
      const next = activePools.find(item => !voted.has(item.id));
      if (!next) { setLoading(false); return; }
      const { data: choices, error: optionsError } = await supabase!
        .from("player_pool_options").select("id,label,sort_order").eq("pool_id", next.id).order("sort_order");
      if (!active || optionsError || !choices?.length) { setLoading(false); return; }
      setPool(next); setOptions(choices as Option[]); setVisible(true); setLoading(false);
    };
    void load();
    return () => { active = false; };
  }, [blocked]);

  async function vote() {
    if (!supabase || !pool || !selected || submitting) return;
    setSubmitting(true); setError("");
    const { error: voteError } = await supabase.rpc("cast_player_pool_vote", {
      p_pool_id: pool.id, p_option_id: selected,
    });
    setSubmitting(false);
    if (voteError) {
      setError(/already voted/i.test(voteError.message) ? "You have already voted in this pool." : voteError.message);
      return;
    }
    setDone(true);
  }

  if (!pool) return null;
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
    <View style={s.backdrop}><View style={s.card}>
      <View style={s.header}><View style={s.icon}><Ionicons name="stats-chart" size={22} color={theme.accent}/></View><View style={{flex:1}}><Text style={s.eyebrow}>PLAYER POLL</Text><Text style={s.title}>{pool.title}</Text></View><Pressable onPress={() => setVisible(false)} accessibilityLabel="Close poll"><Ionicons name="close-circle" size={24} color="#94A3B8"/></Pressable></View>
      {done ? <View style={s.success}><Ionicons name="checkmark-circle" size={38} color="#22C55E"/><Text style={s.question}>Your vote has been recorded!</Text><Text style={s.muted}>Thank you for sharing your opinion.</Text><Pressable onPress={() => setVisible(false)} style={s.submit}><Text style={s.submitText}>DONE</Text></Pressable></View> : <>
        <Text style={s.question}>{pool.question}</Text>
        <ScrollView style={{maxHeight:340}} contentContainerStyle={{gap:9}}>
          {options.map(option => <Pressable key={option.id} onPress={() => setSelected(option.id)} style={[s.option,selected===option.id&&s.optionSelected]}><View style={[s.radio,selected===option.id&&s.radioSelected]}>{selected===option.id&&<View style={s.radioDot}/>}</View><Text style={s.optionText}>{option.label}</Text></Pressable>)}
        </ScrollView>
        {!!error && <Text style={s.error}>{error}</Text>}
        <Text style={s.muted}>One account can vote only once in this poll.</Text>
        <Pressable onPress={() => void vote()} disabled={!selected || submitting} style={[s.submit,(!selected||submitting)&&{opacity:.5}]}>{submitting?<ActivityIndicator color="#fff"/>:<Text style={s.submitText}>SUBMIT VOTE</Text>}</Pressable>
        <Pressable onPress={() => setVisible(false)} style={s.later}><Text style={s.muted}>Maybe later</Text></Pressable>
      </>}
    </View></View>
  </Modal>;
}

const s = StyleSheet.create({
  backdrop:{flex:1,backgroundColor:"rgba(0,0,0,.82)",justifyContent:"center",padding:20},
  card:{maxHeight:"84%",backgroundColor:"#101B2D",borderRadius:20,borderWidth:1,borderColor:"rgba(255,255,255,.14)",padding:18,gap:14},
  header:{flexDirection:"row",alignItems:"center",gap:11},
  icon:{width:42,height:42,borderRadius:14,backgroundColor:"rgba(255,92,0,.14)",alignItems:"center",justifyContent:"center"},
  eyebrow:{color:theme.accent,fontSize:9,fontWeight:"900",letterSpacing:1.5},
  title:{color:"#fff",fontSize:17,fontWeight:"900",marginTop:3},
  question:{color:"#fff",fontSize:16,fontWeight:"800",lineHeight:23},
  option:{minHeight:48,borderRadius:12,borderWidth:1,borderColor:"rgba(255,255,255,.12)",backgroundColor:"rgba(255,255,255,.04)",paddingHorizontal:12,flexDirection:"row",alignItems:"center",gap:10},
  optionSelected:{borderColor:theme.accent,backgroundColor:"rgba(255,92,0,.10)"},
  radio:{width:19,height:19,borderRadius:10,borderWidth:1.5,borderColor:"#718096",alignItems:"center",justifyContent:"center"},
  radioSelected:{borderColor:theme.accent},
  radioDot:{width:9,height:9,borderRadius:5,backgroundColor:theme.accent},
  optionText:{flex:1,color:"#E5EAF2",fontSize:13,fontWeight:"700"},
  muted:{color:"#94A3B8",fontSize:11,lineHeight:17},
  error:{color:"#FCA5A5",fontSize:12},
  submit:{minHeight:46,borderRadius:12,backgroundColor:theme.accent,alignItems:"center",justifyContent:"center"},
  submitText:{color:"#fff",fontSize:13,fontWeight:"900"},
  later:{alignItems:"center",padding:5},
  success:{alignItems:"center",gap:10,paddingVertical:12},
});
