import {useCallback,useEffect,useMemo,useState} from "react";
import {ActivityIndicator,Animated,Easing,Image,ImageBackground,Modal,Pressable,ScrollView,StyleSheet,TextInput,View,useWindowDimensions} from "react-native";
import {Ionicons} from "@expo/vector-icons";
import {TranslatedText as Text} from "@/components/TranslatedText";
import {router,useLocalSearchParams,useFocusEffect} from "expo-router";
import {Screen} from "@/components/Screen";
import {CopyButton,Eyebrow,Heading,Muted,Subheading} from "@/components/UI";
import {supabase} from "@/lib/supabase";
import {theme} from "@/lib/theme";
import {BRAND} from "@/lib/brand";
import {useLanguage} from "@/lib/i18n";
type Category="br_match"|"clash_squad"|"lone_wolf"|"cs_1v1_2v2"|"lw_headshot"|"cs_headshot";
type Row={id:string;uid:string;slug:string;title:string;title_bn:string;cover:string|null;mode:"Solo"|"Duo"|"Squad";category:Category;entry_fee:number;prize_pool:number;per_kill_reward:number;slots:number;slots_filled:number;status:"live"|"upcoming"|"ended";start_at:string;map:string};
const CATEGORIES:{id:Category;title:string;description:string;icon:keyof typeof Ionicons.glyphMap}[]=[
 {id:"br_match",title:"BR MATCH",description:"Solo · Duo · Squad",icon:"shield-outline"},
 {id:"clash_squad",title:"CLASH SQUAD",description:"Clash Squad matches",icon:"people-outline"},
 {id:"lone_wolf",title:"LONE WOLF",description:"Lone Wolf battles",icon:"person-outline"},
 {id:"cs_1v1_2v2",title:"CS 1V1 / 2V2",description:"1 versus 1 · 2 versus 2",icon:"flash-outline"},
 {id:"lw_headshot",title:"LW HEADSHOT",description:"Lone Wolf headshot",icon:"locate-outline"},
 {id:"cs_headshot",title:"CS HEADSHOT",description:"Clash Squad headshot",icon:"flame-outline"},
];
import CATEGORY_ART from "../../../assets/category-sprite.png";
const money=(n:number)=>"৳"+Number(n||0).toLocaleString("en-BD");
function Entrance({children,index}:{children:React.ReactNode;index:number}){const progress=useState(()=>new Animated.Value(0))[0];useEffect(()=>{Animated.timing(progress,{toValue:1,duration:420,delay:Math.min(index,12)*45,easing:Easing.out(Easing.cubic),useNativeDriver:true}).start()},[index,progress]);return <Animated.View style={{opacity:progress,transform:[{translateY:progress.interpolate({inputRange:[0,1],outputRange:[16,0]})}]}}>{children}</Animated.View>;}
function MatchCard({t,language,isJoined}:{t:Row;language:string;isJoined:boolean}){
 const [modal,setModal]=useState<"prizes"|"room"|"teams"|null>(null);
 const [modalLoading,setModalLoading]=useState(false),[modalError,setModalError]=useState("");
 const [prizes,setPrizes]=useState<{place:string;amount:number}[]>([]);
 const [room,setRoom]=useState<{room_id:string|null;room_password:string|null}|null>(null);
 const [teams,setTeams]=useState<{id:string;display_name:string;team_name?:string|null;game_uid?:string|null;slot_number?:number|null;status:string;team_size?:number;teammate_names?:string[]}[]>([]);
 const openModal=async(kind:"prizes"|"room"|"teams")=>{
  setModal(kind);setModalError("");setModalLoading(true);
  if(!supabase){setModalError("Supabase configuration is missing.");setModalLoading(false);return}
  if(kind==="prizes"){
   const {data,error}=await supabase.from("tournament_content").select("prizes").eq("tournament_id",t.id).maybeSingle();
   if(error)setModalError(error.message);else setPrizes(Array.isArray(data?.prizes)?data.prizes as {place:string;amount:number}[]:[]);
  }else if(kind==="room"){
   const {data,error}=await supabase.rpc("get_my_tournament_room_credentials",{p_tournament_id:t.id});
   if(error)setModalError("Room details are available only to eligible confirmed players.");
   else setRoom((data?.[0] as {room_id:string|null;room_password:string|null}|undefined)??null);
  }else{
   const {data,error}=await supabase.rpc("get_public_tournament_roster_v2",{p_tournament_id:t.id});
   if(error)setModalError(error.message);else setTeams((data??[]) as typeof teams);
  }
  setModalLoading(false);
 };
 const [remaining,setRemaining]=useState(()=>Math.max(0,new Date(t.start_at).getTime()-Date.now()));
 useEffect(()=>{const tick=()=>setRemaining(Math.max(0,new Date(t.start_at).getTime()-Date.now()));tick();const timer=setInterval(tick,10000);return()=>clearInterval(timer)},[t.start_at]);
 const seconds=Math.floor(remaining/1000),days=Math.floor(seconds/86400),hours=Math.floor(seconds%86400/3600),minutes=Math.floor(seconds%3600/60),secs=seconds%60;
 const pad=(v:number)=>String(v).padStart(2,"0");
 const countdown=remaining<=0?"Starting / Started":days>0?String(days)+"d "+pad(hours)+":"+pad(minutes)+":"+pad(secs):pad(hours)+":"+pad(minutes)+":"+pad(secs);
 const startDate=new Date(t.start_at).toLocaleString(language==="bn"?"bn-BD":"en-GB",{timeZone:"Asia/Dhaka",dateStyle:"medium",timeStyle:"short"});

 return <View style={s.card}>
  <View style={s.cardTop}>
   <ImageBackground source={{uri:t.cover||BRAND.cover}} imageStyle={s.image} style={s.cardCover}><View style={s.shade}/><Text style={s.coverUid}>{t.uid}</Text></ImageBackground>
   <View style={s.cardHeading}><View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}><Text style={s.cardEyebrow}>{t.mode}</Text>{t.status==="live"?<Text style={s.liveBadge}>● LIVE ON YOUTUBE</Text>:null}</View><Text style={s.cardMode}>{language==="bn"?(t.title_bn||t.title):t.title}</Text><Text style={s.cardTournamentTitle}>{t.map||""}</Text><View style={s.dateLine}><Ionicons name="calendar-outline" size={12} color={theme.accent}/><Text style={s.cardDate}>{startDate}</Text></View></View>
  </View>
  <View style={s.infoBoxes}>
   <View style={s.infoBox}><Text style={s.infoLabel}>TOTAL PRIZE</Text><Text style={s.infoValue}>{money(t.prize_pool)}</Text></View>
   <View style={[s.infoBox,s.freeBox]}><Text style={s.infoLabel}>ENTRY FEE</Text><Text style={[s.infoValue,s.freeValue]}>{money(t.entry_fee)}</Text></View>
   <View style={s.infoBox}><Text style={s.infoLabel}>PER KILL</Text><Text style={s.infoValue}>{money(t.per_kill_reward||0)}</Text></View>
  </View>
  <View style={s.actionBoxes}>
   <Pressable onPress={()=>void openModal("prizes")} style={s.actionBox}><View style={s.actionTitle}><Ionicons name="trophy-outline" size={13} color={theme.gold}/><Text style={s.actionLabel}>PRIZE POOL</Text></View><Text style={s.prize}>{money(t.prize_pool)}</Text><Text style={s.actionHint}>Prize distribution</Text></Pressable>
   <Pressable onPress={()=>void openModal("room")} style={s.roomActionBox}><View style={s.actionTitle}><Ionicons name="key-outline" size={15} color="#fff"/><Text style={s.roomActionLabel}>ROOM ID & PASSWORD</Text></View><Text style={s.roomLink}>VIEW ROOM DETAILS</Text><Text style={s.roomActionHint}>Tap to view your room credentials</Text></Pressable>
  </View>
  <View style={s.cardBottom}>
   <Pressable onPress={()=>void openModal("teams")} style={s.bottomMetric}><Text style={s.bottomLabel}>BOOKED SLOTS</Text><Text style={s.bottomValue}>{t.slots_filled}/{t.slots}</Text><Text style={s.bottomHint}>{Math.max(0,t.slots-t.slots_filled)} slots left</Text></Pressable>
   <View style={s.bottomMetric}><Text style={s.bottomLabel}>LIVE COUNTDOWN</Text><Text style={s.timerValue}>{countdown}</Text></View>
   <Pressable disabled={isJoined||t.slots_filled>=t.slots||t.status==="ended"} onPress={()=>router.push(("/tournaments/"+t.slug+"?register=1") as never)} style={[s.joinPill,(isJoined||t.slots_filled>=t.slots||t.status==="ended")&&{opacity:.55},isJoined&&{backgroundColor:theme.green}]}><Text style={s.joinText}>{isJoined?"JOINED":t.slots_filled>=t.slots||t.status==="ended"?"CLOSED":"JOIN"}</Text><Ionicons name="arrow-forward" size={14} color="#fff"/></Pressable>
  </View>

  <Modal visible={modal!==null} transparent animationType="fade" onRequestClose={()=>setModal(null)}>
   <View style={s.modalBackdrop}><View style={s.modalCard}>
    <View style={s.modalHeader}><Text style={s.modalTitle}>{modal==="prizes"?"PRIZE DISTRIBUTION":modal==="room"?"ROOM ID & PASSWORD":"BOOKED SLOTS"}</Text><Pressable onPress={()=>setModal(null)}><Ionicons name="close" size={22} color="#fff"/></Pressable></View>
    <ScrollView style={{maxHeight:500}} keyboardShouldPersistTaps="handled">{modalLoading?<ActivityIndicator color={theme.accent}/>:modalError?<Text style={s.modalError}>{modalError}</Text>:modal==="prizes"?prizes.length?prizes.map((p,i)=><View key={i} style={s.modalRow}><Text style={s.modalRowTitle}>{p.place}</Text><Text style={s.modalAmount}>{money(p.amount)}</Text></View>):<Muted>Prize distribution has not been published yet.</Muted>:modal==="room"?room?<View style={{gap:12}}><View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10,padding:10,borderRadius:10,backgroundColor:"rgba(255,255,255,.05)"}}><View style={{flex:1,minWidth:0}}><Muted>ROOM ID</Muted><Text style={s.modalSecret}>{room.room_id||"Not published"}</Text></View>{room.room_id&&<CopyButton value={room.room_id} label="Copy" copiedLabel="Copied!" compact/>}</View><View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10,padding:10,borderRadius:10,backgroundColor:"rgba(255,255,255,.05)"}}><View style={{flex:1,minWidth:0}}><Muted>PASSWORD</Muted><Text style={s.modalSecret}>{room.room_password||"Not published"}</Text></View>{room.room_password&&<CopyButton value={room.room_password} label="Copy" copiedLabel="Copied!" compact/>}</View></View>:<Muted>Room credentials are not available yet.</Muted>:teams.length?teams.map((p,i)=><View key={p.id} style={s.modalRow}><View style={{flex:1}}><Text style={s.modalRowTitle}>{p.slot_number||i+1}. {p.team_name||p.display_name}</Text><Text style={s.modalSub}>{p.display_name}{p.teammate_names?.length?" · "+p.teammate_names.join(", "):""}{p.team_size&&p.team_size>1?" · "+p.team_size+" players":""}{p.game_uid?" · UID "+p.game_uid:""}</Text></View><Text style={s.modalStatus}>{p.status}</Text></View>):<Muted>No players have booked slots yet.</Muted>}
    </ScrollView>
   </View></View>
  </Modal>
 </View>;
}
export default function Tournaments(){
 const {t:translate,language}=useLanguage();
 const {width:windowWidth}=useWindowDimensions();
 const categoryCardWidth=Math.max(140,(windowWidth-42)/2);
 const categoryCardHeight=categoryCardWidth*0.70;
 const {category:categoryParam}=useLocalSearchParams<{category?:string}>();
 const [rows,setRows]=useState<Row[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[category,setCategory]=useState<Category|null>(null),[bookedIds,setBookedIds]=useState<string[]>([]);
 const [query,setQuery]=useState(""),[visible,setVisible]=useState(12);const [categoryImages,setCategoryImages]=useState<Record<string,string>>({});
 useEffect(()=>{setCategory(CATEGORIES.some(item=>item.id===categoryParam)?categoryParam as Category:null)},[categoryParam]);
 const load=useCallback(async()=>{if(!supabase){setError("Supabase configuration is missing.");setLoading(false);return}setLoading(true);const {data,error}=await supabase.from("tournaments").select("id,uid,slug,title,title_bn,cover,mode,category,entry_fee,prize_pool,per_kill_reward,slots,slots_filled,status,start_at,map").eq("is_hidden",false).is("deleted_at",null).order("start_at",{ascending:true});if(error)setError(error.message);else{setError("");setRows((data??[]) as Row[])}setLoading(false)},[]);
 useEffect(()=>{void load()},[load]);

 useFocusEffect(useCallback(()=>{
  let active=true;
  setQuery("");setVisible(12);
  const refreshBooked=async()=>{
   if(!supabase){if(active)setBookedIds([]);return}
   const {data:user}=await supabase.auth.getUser();
   if(!user.user){if(active)setBookedIds([]);return}
   const {data,error:bookedError}=await supabase.from("tournament_participants").select("tournament_id").eq("user_id",user.user.id).in("status",["registered","confirmed"]);
   if(active&&!bookedError)setBookedIds([...new Set((data??[]).map(x=>x.tournament_id))]);
  };
  const refreshCategoryImages=async()=>{
   if(!supabase)return;
   const {data,error}=await supabase.from("website_settings").select("key,value").in("key",["category_image_br_match","category_image_clash_squad","category_image_lone_wolf","category_image_cs_1v1_2v2","category_image_lw_headshot","category_image_cs_headshot"]);
   if(active&&!error)setCategoryImages(Object.fromEntries((data??[]).map(row=>[row.key.replace("category_image_",""),row.value])));
  };
  void refreshBooked();
  void refreshCategoryImages();
  return()=>{active=false};
 },[]));
 const filtered=useMemo(()=>{const list=rows.filter(t=>(t.category||"br_match")===category&&(!query.trim()||[t.title,t.title_bn,t.mode,t.map,t.uid].some(v=>String(v??"").toLowerCase().includes(query.trim().toLowerCase()))));list.sort((a,b)=>Number(bookedIds.includes(b.id))-Number(bookedIds.includes(a.id))||new Date(a.start_at).getTime()-new Date(b.start_at).getTime());return list},[rows,category,query,bookedIds]);
 const reset=()=>{setQuery("");setVisible(12)};
 const selected=CATEGORIES.find(c=>c.id===category);
 return <Screen onRefresh={load}><Eyebrow>BANGLAR TOURNAMENTS / COMPETE</Eyebrow><Heading>Tournament</Heading>
 {!category?<><Muted>Choose a match category to explore available tournaments.</Muted>{loading?<ActivityIndicator color={theme.accent}/>:error?<View style={s.empty}><Subheading>Could not load tournaments</Subheading><Muted>{error}</Muted></View>:<View style={s.categoryGrid}>{CATEGORIES.map((item,index)=>{const count=rows.filter(t=>(t.category||"br_match")===item.id).length;const column=index%3;const row=Math.floor(index/3);return <Pressable key={item.id} onPress={()=>router.push((`/(tabs)/tournaments/category/${item.id}`) as never)} style={[s.categoryCard,{width:categoryCardWidth,height:categoryCardHeight}]}><Image source={categoryImages[item.id]?{uri:categoryImages[item.id]}:CATEGORY_ART} resizeMode={categoryImages[item.id]?"cover":"stretch"} style={[s.categoryArt,categoryImages[item.id]?{width:"100%",height:"100%"}:{width:categoryCardWidth*3,height:categoryCardHeight*2,transform:[{translateX:-column*categoryCardWidth},{translateY:-row*categoryCardHeight}]}]}/><View style={s.categoryShade}/><View style={s.categoryTop}><View style={s.categoryIcon}><Ionicons name={item.icon} size={16} color="#fff"/></View><View style={s.categoryArrow}><Ionicons name="arrow-forward" size={13} color="#fff"/></View></View><View style={s.categoryCopy}><Text style={s.categoryTitle}>{item.title}</Text><Text style={s.categoryDescription}>{item.description}</Text><View style={s.categoryBottom}><Text style={s.categoryCount}>{count} MATCHES</Text><View style={s.categoryAccent}/></View></View></Pressable>})}</View>}</>
 :<><Pressable onPress={()=>router.back()} style={s.back}><Ionicons name="arrow-back" size={17} color={theme.accent}/><Text style={s.backText}>ALL CATEGORIES</Text></Pressable><View style={s.categoryHeading}><View><Eyebrow>TOURNAMENT CATEGORY</Eyebrow><Subheading>{selected?.title??"Tournament"}</Subheading></View><Text style={s.categoryCount}>{filtered.length} MATCHES</Text></View>
 <TextInput value={query} onChangeText={v=>{setQuery(v);setVisible(12)}} placeholder={translate("tournament.searchPlaceholder")} placeholderTextColor={theme.muted} style={s.search}/>
 <View style={s.countRow}><Subheading>{translate("tournaments.available")}</Subheading><Text style={s.count}>{filtered.length} MATCHES</Text></View>
 {loading?<ActivityIndicator color={theme.accent}/>:error?<View style={s.empty}><Subheading>{translate("tournaments.error")}</Subheading><Muted>{error}</Muted></View>:filtered.length===0?<View style={s.empty}><Subheading>{translate("tournaments.none")}</Subheading><Muted>{translate("tournaments.tryFilters")}</Muted><Pressable onPress={reset}><Text style={s.viewAll}>{translate("tournaments.resetFilters")}</Text></Pressable></View>:filtered.slice(0,visible).map((t,index)=><Entrance key={t.id} index={index}><MatchCard t={t} language={language} isJoined={bookedIds.includes(t.id)}/></Entrance>)}
 {visible<filtered.length&&<Pressable style={s.loadMore} onPress={()=>setVisible(v=>v+12)}><Text style={s.loadText}>{translate("tournaments.more")}</Text></Pressable>}</>}
 </Screen>;
}
const s=StyleSheet.create({
 categoryGrid:{flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between",rowGap:12},categoryCard:{position:"relative",overflow:"hidden",backgroundColor:"#08111F",borderWidth:1,borderColor:"rgba(255,255,255,.12)",borderRadius:18},categoryArt:{position:"absolute",top:0,left:0},categoryShade:{...StyleSheet.absoluteFillObject,backgroundColor:"rgba(3,8,18,.38)"},categoryTop:{position:"absolute",top:9,left:10,right:10,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},categoryIcon:{width:30,height:30,borderRadius:10,backgroundColor:"rgba(4,10,22,.78)",borderWidth:1,borderColor:"rgba(255,255,255,.20)",alignItems:"center",justifyContent:"center"},categoryArrow:{width:25,height:25,borderRadius:13,backgroundColor:"rgba(4,10,22,.72)",alignItems:"center",justifyContent:"center"},categoryCopy:{position:"absolute",left:11,right:9,bottom:9,gap:3},categoryTitle:{color:"#fff",fontSize:11,fontWeight:"900",letterSpacing:.35,textShadowColor:"rgba(0,0,0,.85)",textShadowRadius:7},categoryDescription:{color:"#D5DFED",fontSize:8,fontWeight:"700"},categoryBottom:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginTop:2},categoryCount:{color:"#FFD0B5",fontSize:8,fontWeight:"900",letterSpacing:.7},categoryAccent:{width:27,height:3,borderRadius:2,backgroundColor:theme.accent},back:{flexDirection:"row",alignItems:"center",gap:7,alignSelf:"flex-start",paddingVertical:5},backText:{color:theme.accent,fontSize:10,fontWeight:"900",letterSpacing:.7},categoryHeading:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10},
 filterHeader:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12},filterToggle:{flex:1,flexDirection:"row",alignItems:"center",justifyContent:"space-between",padding:13,backgroundColor:theme.surface,borderWidth:1,borderColor:theme.border,borderRadius:12},filterToggleText:{color:"#fff",fontWeight:"900",fontSize:12,letterSpacing:.5},filterSummary:{color:theme.accent,fontSize:9,fontWeight:"900"},resetText:{color:theme.accent,fontSize:10,fontWeight:"900",padding:8},filterPanel:{padding:13,gap:13,backgroundColor:"rgba(255,255,255,.035)",borderWidth:1,borderColor:theme.border,borderRadius:14},filterGroup:{gap:8},filterLabel:{color:theme.muted,fontSize:9,fontWeight:"900",letterSpacing:1},search:{backgroundColor:theme.surface,color:theme.text,borderWidth:1,borderColor:theme.border,borderRadius:12,padding:14,fontSize:14},filters:{flexDirection:"row",flexWrap:"wrap",gap:7},chip:{borderWidth:1,borderColor:theme.border,borderRadius:22,paddingVertical:8,paddingHorizontal:13,backgroundColor:"rgba(255,255,255,.04)"},active:{backgroundColor:theme.accent,borderColor:theme.accent},chipText:{color:theme.muted,fontSize:11,fontWeight:"800"},activeText:{color:"#fff"},countRow:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginTop:3},count:{color:theme.accent,fontSize:10,fontWeight:"900",letterSpacing:1},inlinePanel:{padding:13,borderTopWidth:1,borderTopColor:theme.border,gap:8,backgroundColor:"rgba(0,0,0,.16)"},panelGroup:{gap:7,marginTop:10},panelHeading:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:3},panelTitle:{color:theme.accent,fontSize:10,fontWeight:"900",letterSpacing:.8},panelClose:{color:theme.muted,fontSize:9,fontWeight:"900"},panelText:{color:"#E5EAF2",fontSize:11,lineHeight:17},panelRow:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",padding:9,borderRadius:8,backgroundColor:"rgba(255,255,255,.05)"},modalBackdrop:{flex:1,backgroundColor:"rgba(0,0,0,.78)",justifyContent:"center",padding:18},modalCard:{maxHeight:"82%",backgroundColor:"#101B2D",borderRadius:18,borderWidth:1,borderColor:theme.border,padding:16,gap:12},modalHeader:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:4},modalTitle:{color:"#fff",fontSize:13,fontWeight:"900",letterSpacing:.8},modalRow:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10,padding:11,borderRadius:10,backgroundColor:"rgba(255,255,255,.05)"},modalRowTitle:{color:"#fff",fontSize:12,fontWeight:"800"},modalAmount:{color:theme.gold,fontSize:14,fontWeight:"900"},modalSub:{color:theme.muted,fontSize:9,marginTop:3},modalStatus:{color:theme.green,fontSize:9,fontWeight:"900"},modalSecret:{color:"#fff",fontSize:16,fontWeight:"900",marginVertical:5},modalError:{color:"#FCA5A5",fontSize:12},card:{backgroundColor:theme.surface,borderWidth:1,borderColor:theme.border,borderRadius:18,overflow:"hidden"},cardTop:{flexDirection:"row",gap:12,padding:13,borderBottomWidth:1,borderBottomColor:theme.border},cardCover:{width:102,height:102,borderRadius:12,overflow:"hidden",backgroundColor:theme.backgroundAlt,justifyContent:"flex-end",padding:7},image:{opacity:.85},shade:{...StyleSheet.absoluteFillObject,backgroundColor:"rgba(5,11,22,.40)"},coverUid:{color:"#fff",fontSize:9,fontWeight:"900",backgroundColor:"rgba(0,0,0,.55)",alignSelf:"flex-start",paddingHorizontal:6,paddingVertical:4,borderRadius:5},cardHeading:{flex:1,justifyContent:"center",gap:5},cardEyebrow:{color:theme.accent,fontSize:9,fontWeight:"900",letterSpacing:1},liveBadge:{color:"#FCA5A5",fontSize:8,fontWeight:"900",backgroundColor:"rgba(220,38,38,.18)",paddingHorizontal:6,paddingVertical:4,borderRadius:5},cardMode:{color:"#fff",fontSize:20,fontWeight:"900"},dateLine:{flexDirection:"row",alignItems:"center",gap:5,flexWrap:"wrap"},roomDateLabel:{color:theme.muted,fontSize:8,fontWeight:"900",letterSpacing:.45},cardDate:{color:theme.muted,fontSize:10,flexShrink:1},cardTournamentTitle:{color:"#AAB7C9",fontSize:10},infoBoxes:{flexDirection:"row",gap:7,paddingHorizontal:12,paddingTop:12},infoBox:{flex:1,minWidth:0,alignItems:"center",justifyContent:"center",paddingVertical:11,paddingHorizontal:3,borderRadius:10,backgroundColor:"rgba(255,255,255,.045)",borderWidth:1,borderColor:theme.border},freeBox:{backgroundColor:"rgba(16,185,129,.07)",borderColor:"rgba(16,185,129,.25)"},infoLabel:{color:theme.muted,fontSize:8,fontWeight:"900",letterSpacing:.35,textAlign:"center"},infoValue:{color:"#fff",fontSize:13,fontWeight:"900",marginTop:5},freeValue:{color:"#34D399"},actionBoxes:{flexDirection:"row",gap:8,paddingHorizontal:12,paddingTop:10},actionBox:{flex:1,minWidth:0,padding:11,borderRadius:11,backgroundColor:"rgba(255,255,255,.035)",borderWidth:1,borderColor:theme.border},roomActionBox:{flex:1,minWidth:0,padding:11,borderRadius:11,backgroundColor:"rgba(255,92,0,.16)",borderWidth:1.5,borderColor:"rgba(255,122,51,.75)"},roomActionLabel:{color:"#FFD0B5",fontSize:8,fontWeight:"900",letterSpacing:.35,flexShrink:1},roomActionHint:{color:"#FFD0B5",fontSize:8,marginTop:3},actionTitle:{flexDirection:"row",alignItems:"center",gap:5},actionLabel:{color:theme.muted,fontSize:8,fontWeight:"900",letterSpacing:.3,flexShrink:1},prize:{color:theme.gold,fontSize:17,fontWeight:"900",marginTop:7},roomLink:{color:"#fff",fontSize:12,fontWeight:"900",marginTop:9},actionHint:{color:theme.muted,fontSize:8,marginTop:3},cardBottom:{flexDirection:"row",alignItems:"center",gap:7,padding:12},bottomMetric:{flex:1,minWidth:0,padding:9,borderRadius:10,backgroundColor:"rgba(255,255,255,.045)"},bottomLabel:{color:theme.muted,fontSize:8,fontWeight:"900",letterSpacing:.3},bottomValue:{color:"#fff",fontSize:14,fontWeight:"900",marginTop:5},bottomHint:{color:theme.muted,fontSize:8,marginTop:2},timerValue:{color:"#FDBA74",fontSize:11,fontWeight:"900",marginTop:6},joinPill:{flexDirection:"row",alignItems:"center",gap:5,backgroundColor:theme.accent,paddingVertical:13,paddingHorizontal:11,borderRadius:10},joinText:{color:"#fff",fontSize:10,fontWeight:"900"},empty:{backgroundColor:theme.surface,borderWidth:1,borderColor:theme.border,borderRadius:16,padding:18,gap:8},viewAll:{color:theme.accent,fontSize:11,fontWeight:"900"},loadMore:{padding:15,backgroundColor:theme.surface,borderRadius:12,alignItems:"center",borderColor:theme.border,borderWidth:1},loadText:{color:theme.accent,fontWeight:"900",fontSize:12}
});
