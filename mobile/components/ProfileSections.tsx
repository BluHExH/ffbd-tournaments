import {useCallback,useEffect,useState} from "react";
import {router} from "expo-router";
import {ActivityIndicator,Alert,Image,Linking,Modal,Pressable,ScrollView,Share,StyleSheet,TextInput,View} from "react-native";
import {Ionicons} from "@expo/vector-icons";
import {TranslatedText as Text} from "@/components/TranslatedText";
import {Card,Heading,Muted,Subheading,Button,CopyButton} from "@/components/UI";
import {Screen} from "@/components/Screen";
import {supabase} from "@/lib/supabase";
import {theme} from "@/lib/theme";
import {BRAND} from "@/lib/brand";
import {useLanguage} from "@/lib/i18n";

function BackLink(){return <Pressable onPress={()=>router.replace("/(tabs)/account")} style={{alignSelf:"flex-start",paddingVertical:4}}><Text style={{color:theme.accent,fontSize:12,fontWeight:"900"}}>← BACK TO PROFILE</Text></Pressable>};
const money=(paisa:number)=>"৳"+(Number(paisa||0)/100).toLocaleString("en-BD",{maximumFractionDigits:2});
const date=(value:string)=>new Date(value).toLocaleString("en-GB",{timeZone:"Asia/Dhaka"});
const statusColor=(status:string)=>status==="approved"||status==="confirmed"||status==="live"||status==="completed"?"#22C55E":status==="rejected"||status==="cancelled"||status==="failed"?"#F87171":"#FBBF24";

export function PlayerProfileSection(){
 const {t}=useLanguage();
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [userId,setUserId]=useState("");const [publicPlayerId,setPublicPlayerId]=useState("");const [email,setEmail]=useState("");const [username,setUsername]=useState("");const [phone,setPhone]=useState("");const [gameUid,setGameUid]=useState("");const [newEmail,setNewEmail]=useState("");const [pendingEmail,setPendingEmail]=useState("");const [emailCode,setEmailCode]=useState("");const [emailCodeVisible,setEmailCodeVisible]=useState(false);const [currentPassword,setCurrentPassword]=useState("");const [newPassword,setNewPassword]=useState("");
 const load=useCallback(async()=>{
  if(!supabase){setLoading(false);setError("App connection is not configured.");return}
  setLoading(true);
  const {data,error}=await supabase.auth.getUser();
  if(error||!data.user){setError("Please sign in to edit your profile.");setLoading(false);return}
  setUserId(data.user.id);setEmail(data.user.email??"");setNewEmail(data.user.email??"");
  const [profile,privateProfile]=await Promise.all([
   supabase.from("player_profiles").select("username,game_uid,public_player_id").eq("user_id",data.user.id).maybeSingle(),
   supabase.from("player_private_profiles").select("phone_number").eq("user_id",data.user.id).maybeSingle()
  ]);
  if(profile.error||privateProfile.error)setError(profile.error?.message||privateProfile.error?.message||"Unable to load profile.");
  setPublicPlayerId(profile.data?.public_player_id!=null?String(profile.data.public_player_id).padStart(8,"0"):"");setUsername(profile.data?.username??"");setGameUid(profile.data?.game_uid??"");setPhone(privateProfile.data?.phone_number??"");setLoading(false);
 },[]);
 useEffect(()=>{void load()},[load]);

 const saveProfile=async()=>{
  if(!supabase||!userId)return;
  setError("");setNotice("");
  if(username.trim().length<3){setError("Username must contain at least 3 characters.");return}
  setBusy(true);
  const [p,pp]=await Promise.all([
   supabase.from("player_profiles").update({username:username.trim(),game_uid:gameUid.trim()||null,updated_at:new Date().toISOString()}).eq("user_id",userId),
   supabase.from("player_private_profiles").upsert({user_id:userId,phone_number:phone.trim()||null},{onConflict:"user_id"})
  ]);
  setBusy(false);
  if(p.error||pp.error){setError(p.error?.message||pp.error?.message||"Unable to save profile.");return}
  setNotice("Player profile updated.");
 };

   const requestEmailChange=async()=>{
   if(!supabase||busy)return;
   const target=newEmail.trim().toLowerCase();
   if(!target||!/^\S+@\S+\.\S+$/.test(target)){setError("Enter a valid new email address.");return}
   if(target===email.toLowerCase()){setError("This is already your current email address.");return}
   setError("");setNotice("");setBusy(true);
   try{
    const {error}=await supabase.auth.reauthenticate();
    if(error)throw error;
    setPendingEmail(target);setEmailCode("");setEmailCodeVisible(true);
    setNotice("An 8-digit verification code was sent only to your current email address: "+email+".");
   }catch(cause){setError(cause instanceof Error?cause.message:"Unable to send a verification code to your current email address.")}
   finally{setBusy(false)}
  };

  const confirmEmailChange=async()=>{
   if(!supabase||!pendingEmail||busy)return;
   const token=emailCode.trim();
   if(!/^\d{8}$/.test(token)){setError("Enter the 8-digit code sent to your current email address.");return}
   setError("");setNotice("");setBusy(true);
   try{
    const {data,error}=await supabase.functions.invoke("account-security-update",{body:{action:"change_email",newEmail:pendingEmail,token}});
    if(error)throw error;
    if(data?.error)throw new Error(data.error);
    const {data:userData,error:userError}=await supabase.auth.getUser();
    if(userError)throw userError;
    const confirmedEmail=userData.user?.email??pendingEmail;
    setEmail(confirmedEmail);setNewEmail(confirmedEmail);setPendingEmail("");setEmailCode("");setEmailCodeVisible(false);
    setNotice("Email address updated successfully.");
   }catch(cause){setError(cause instanceof Error?cause.message:"Unable to verify the current email code or update your email address.")}
   finally{setBusy(false)}
  };

  const resendEmailCode=async()=>{
   if(!supabase||!pendingEmail||busy)return;
   setError("");setNotice("");setBusy(true);
   try{
    const {error}=await supabase.auth.reauthenticate();
    if(error)throw error;
    setEmailCode("");setNotice("A new 8-digit verification code was sent only to your current email address: "+email+".");
   }catch(cause){setError(cause instanceof Error?cause.message:"Unable to resend the current-email verification code.")}
   finally{setBusy(false)}
  };

  const savePassword=async()=>{
   if(!supabase||busy)return;
   if(!currentPassword){setError("Enter your current password.");return}
   if(newPassword.length<8){setError("New password must contain at least 8 characters.");return}
   if(newPassword===currentPassword){setError("Your new password must be different from the current password.");return}
   setError("");setNotice("");setBusy(true);
   try{
    const {data,error}=await supabase.functions.invoke("account-security-update",{body:{action:"change_password",currentPassword,newPassword}});
    if(error)throw error;
    if(data?.error)throw new Error(data.error);
    setCurrentPassword("");setNewPassword("");setNotice("Password updated successfully.");
   }catch(cause){setError(cause instanceof Error?cause.message:"Current password verification failed or password could not be updated.")}
   finally{setBusy(false)}
  };

return <Screen onRefresh={load}><BackLink/><Muted>PLAYER ACCOUNT</Muted><Heading>My Profile</Heading>{loading?<ActivityIndicator color={theme.accent}/>:<>
  <Card>
   <Subheading>Personal details</Subheading><Muted>Signed in as {email}</Muted><Muted>PLAYER ID: {publicPlayerId||"Loading…"}</Muted>
   <TextInput style={s.input} value={username} onChangeText={setUsername} placeholder={t("profile.usernamePlaceholder")} placeholderTextColor={theme.muted}/>
   <TextInput style={s.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder={t("profile.phonePlaceholder")} placeholderTextColor={theme.muted}/>
   <TextInput style={s.input} value={gameUid} onChangeText={setGameUid} placeholder={t("profile.uidPlaceholder")} placeholderTextColor={theme.muted}/>
   <Button loading={busy} onPress={saveProfile}>SAVE PROFILE</Button>
  </Card>
  <Card>
   <Subheading>Change email</Subheading>
   <Muted>Current email: {email}</Muted>
   <TextInput style={s.input} value={newEmail} onChangeText={setNewEmail} editable={!emailCodeVisible} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" placeholder={t("auth.newEmailPlaceholder")} placeholderTextColor={theme.muted}/>
   {!emailCodeVisible?<Button loading={busy} onPress={requestEmailChange}>SEND VERIFICATION CODE</Button>:<>
    <Muted>{ "Enter the 8-digit code sent to your current email address: "+email}</Muted>
    <TextInput style={s.input} value={emailCode} onChangeText={value=>setEmailCode(value.replace(/\D/g,"").slice(0,8))} keyboardType="number-pad" maxLength={8} autoComplete="one-time-code" textContentType="oneTimeCode" placeholder="ENTER 8-DIGIT CODE" placeholderTextColor={theme.muted}/>
    <Button loading={busy} onPress={confirmEmailChange}>{"VERIFY & UPDATE EMAIL"}</Button>
    <Button loading={busy} onPress={resendEmailCode}>RESEND CODE</Button>
   </>}
  </Card>
  
  <Card>
   <Subheading>Change password</Subheading>
   <TextInput style={s.input} value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry autoCapitalize="none" textContentType="password" placeholder="ENTER YOUR CURRENT PASSWORD" placeholderTextColor={theme.muted}/>
   <TextInput style={s.input} value={newPassword} onChangeText={setNewPassword} secureTextEntry autoCapitalize="none" textContentType="newPassword" placeholder={t("auth.newPasswordPlaceholder")} placeholderTextColor={theme.muted}/>
   <Button loading={busy} onPress={savePassword}>UPDATE PASSWORD</Button>
  </Card>
 </>}{error?<Text style={s.error}>{error}</Text>:null}{notice?<Text style={s.success}>{notice}</Text>:null}</Screen>;
}

type MatchRow={id:string;tournament_id:string;display_name:string;team_name:string|null;game_uid:string|null;status:string;created_at:string;tournaments:{title:string;slug:string;status:string;start_at:string}|null};
export function MyMatchesSection(){
 const {t:translate}=useLanguage();
 const [rows,setRows]=useState<MatchRow[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[rooms,setRooms]=useState<Record<string,{room_id:string|null;room_password:string|null}>>({});
 const [selectedMatchId,setSelectedMatchId]=useState<string|null>(null),[now,setNow]=useState(Date.now());
 const load=useCallback(async()=>{if(!supabase){setLoading(false);return}const {data:user}=await supabase.auth.getUser();if(!user.user){setError(translate("match.signIn"));setLoading(false);return}const {data,error}=await supabase.from("tournament_participants").select("id,tournament_id,display_name,team_name,game_uid,status,created_at,tournaments(title,slug,status,start_at)").eq("user_id",user.user.id).order("created_at",{ascending:false});if(error)setError(error.message);setRows((data??[]) as unknown as MatchRow[]);setLoading(false)},[translate]);
 useEffect(()=>{void load()},[load]);
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[]);
 const selectedForRoom=rows.find(row=>row.id===selectedMatchId)??null;
 const selectedRoomStart=selectedForRoom?.tournaments?.start_at;
 const roomUnlockReady=!!selectedRoomStart&&new Date(selectedRoomStart).getTime()-now<=10*60*1000;
 useEffect(()=>{
  const client=supabase;
  if(!selectedForRoom||!roomUnlockReady||selectedForRoom.tournaments?.status==="ended"||!client)return;
  let active=true;
  const fetchRoom=async()=>{
   const {data,error}=await client.rpc("get_my_tournament_room",{p_tournament_id:selectedForRoom.tournament_id});
   if(!active)return;
   if(error){setError(error.message);return}
   const result=Array.isArray(data)?data[0]:data;
   const credentials=result??{room_id:null,room_password:null};
   setRooms(v=>({...v,[selectedForRoom.tournament_id]:credentials}));
   if(credentials.room_id||credentials.room_password){clearInterval(poll)}
  };
  const poll=setInterval(()=>void fetchRoom(),10000);
  void fetchRoom();
  return()=>{active=false;clearInterval(poll)};
 },[selectedMatchId,selectedForRoom,selectedForRoom?.tournament_id,selectedRoomStart,roomUnlockReady]);
 const reveal=async(row:MatchRow)=>{
  const tournament=row.tournaments;
  if(tournament?.status==="ended"){Alert.alert("Tournament Ended","This tournament has ended.");return}
  setSelectedMatchId(row.id);setError("");
 };
 const selected=rows.find(row=>row.id===selectedMatchId)??null;
 const selectedTournament=selected?.tournaments??null;
 const remaining=Math.max(0,new Date(selectedTournament?.start_at??now).getTime()-now);
 const totalSeconds=Math.floor(remaining/1000),days=Math.floor(totalSeconds/86400),hours=Math.floor(totalSeconds%86400/3600),minutes=Math.floor(totalSeconds%3600/60),seconds=totalSeconds%60;
 const pad=(v:number)=>String(v).padStart(2,"0");
 const countdown=days>0?days+"d "+pad(hours)+":"+pad(minutes)+":"+pad(seconds):pad(hours)+":"+pad(minutes)+":"+pad(seconds);
 return <Screen onRefresh={load}><Muted>{translate("match.center").toUpperCase()}</Muted><Heading>{translate("match.title")}</Heading>{loading?<ActivityIndicator color={theme.accent}/>:rows.length?rows.map(row=>{const t=row.tournaments;const ended=!!t&&t.status==="ended";const live=!!t&&t.status==="live";const upcoming=!!t&&t.status==="upcoming";return <Card key={row.id}><View style={s.between}><Subheading>{t?.title??"Tournament"}</Subheading><Text style={[s.status,{color:statusColor(ended?"ended":live?"live":row.status)}]}>{ended?"ENDED":live?"LIVE":upcoming?"UPCOMING":row.status.toUpperCase()}</Text></View><Muted>{row.display_name}{row.team_name?" · "+row.team_name:""}{row.game_uid?" · UID "+row.game_uid:""}</Muted><Muted>Start: {t?date(t.start_at):"Schedule pending"}</Muted>{t?<Button onPress={()=>void reveal(row)}>VIEW ROOM DETAILS</Button>:null}{rooms[row.tournament_id]?<View style={s.room}><Text style={s.roomText}>Room ID: {rooms[row.tournament_id].room_id||"Not published"}</Text>{rooms[row.tournament_id].room_id?<CopyButton compact value={rooms[row.tournament_id].room_id??""} label="COPY ROOM ID" copiedLabel="COPIED" onError={()=>setError("Could not copy room details.")}/>:null}<Text style={s.roomText}>Password: {rooms[row.tournament_id].room_password||"Not published"}</Text>{rooms[row.tournament_id].room_password?<CopyButton compact value={rooms[row.tournament_id].room_password??""} label="COPY PASSWORD" copiedLabel="COPIED" onError={()=>setError("Could not copy room details.")}/>:null}</View>:null}</Card>}) : <Card><Muted>{translate("match.empty")}</Muted></Card>}{error?<Text style={s.error}>{error}</Text>:null}
 <Modal visible={!!selectedMatchId} transparent animationType="fade" onRequestClose={()=>setSelectedMatchId(null)}><View style={s.matchModalBackdrop}><View style={s.matchModalCard}><View style={s.between}><Subheading>TOURNAMENT DETAILS</Subheading><Pressable onPress={()=>setSelectedMatchId(null)}><Ionicons name="close" size={22} color="#fff"/></Pressable></View><Muted>{selectedTournament?.title??"Tournament"}</Muted><Muted>{selectedTournament?.status==="live"?"Tournament is live now.":"Time remaining until tournament starts"}</Muted><Text style={s.matchCountdown}>{remaining<=0?"STARTING / LIVE":countdown}</Text>{roomUnlockReady?(selected&&rooms[selected.tournament_id]&&(rooms[selected.tournament_id].room_id||rooms[selected.tournament_id].room_password)?<View style={s.room}><Text style={s.roomText}>Room ID: {rooms[selected.tournament_id].room_id||"Not published"}</Text>{rooms[selected.tournament_id].room_id?<CopyButton compact value={rooms[selected.tournament_id].room_id??""} label="COPY ROOM ID" copiedLabel="COPIED" onError={()=>setError("Could not copy room ID.")}/>:null}<Text style={s.roomText}>Password: {rooms[selected.tournament_id].room_password||"Not published"}</Text>{rooms[selected.tournament_id].room_password?<CopyButton compact value={rooms[selected.tournament_id].room_password??""} label="COPY PASSWORD" copiedLabel="COPIED" onError={()=>setError("Could not copy password.")}/>:null}</View>:<Muted>Room details unlock 10 minutes before the match. If Admin has not published them yet, this section will update automatically.</Muted>):<Muted>Room ID and Password will unlock 10 minutes before the match starts.</Muted>}<Button onPress={()=>setSelectedMatchId(null)}>CLOSE</Button></View></View></Modal>
 </Screen>;
}

type ResultTournament={tournament_id:string;tournament_title:string;finalized_at:string;result_count:number};
type PublicTournamentResult={id:string;tournament_id:string;participant_name:string;team_name:string|null;rank:number;kills:number;points:number;prize_amount:number};
const placeLabel=(rank:number)=>{const mod100=rank%100;const suffix=mod100>=11&&mod100<=13?"TH":rank%10===1?"ST":rank%10===2?"ND":rank%10===3?"RD":"TH";return rank+suffix+" PLACE"};
export function ResultsSection(){
 const {t:translate}=useLanguage();
 const [tournaments,setTournaments]=useState<ResultTournament[]>([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState("");
 const [selectedTournamentId,setSelectedTournamentId]=useState<string|null>(null);
 const [detailRows,setDetailRows]=useState<PublicTournamentResult[]>([]);
 const [detailLoading,setDetailLoading]=useState(false),[detailError,setDetailError]=useState("");
 const selectedTournament=tournaments.find(row=>row.tournament_id===selectedTournamentId)??null;
 const load=useCallback(async()=>{
  if(!supabase){setError("App connection is not configured.");setLoading(false);return}
  setLoading(true);setError("");
  const {data,error}=await supabase.rpc("get_public_tournament_results_index");
  if(error){setError(error.message);setTournaments([])}else setTournaments((data??[]) as ResultTournament[]);
  setLoading(false);
 },[]);
 useEffect(()=>{void load()},[load]);
 const openTournament=async(row:ResultTournament)=>{
  if(!supabase)return;
  setSelectedTournamentId(row.tournament_id);setDetailRows([]);setDetailError("");setDetailLoading(true);
  const {data,error}=await supabase.rpc("get_public_tournament_results",{p_tournament_id:row.tournament_id});
  if(error)setDetailError(error.message);else setDetailRows((data??[]) as PublicTournamentResult[]);
  setDetailLoading(false);
 };
 return <Screen onRefresh={load}>
  <Muted>{translate("results.performance")}</Muted>
  <Heading>{translate("results.title")}</Heading>
  {loading?<ActivityIndicator color={theme.accent}/>:tournaments.length?tournaments.map(row=><Pressable key={row.tournament_id} accessibilityRole="button" onPress={()=>void openTournament(row)}>
   <Card>
    <View style={s.between}><View style={{flex:1,paddingRight:10}}><Subheading>{row.tournament_title}</Subheading><Muted>{row.result_count} player/team position{row.result_count===1?"":"s"} published</Muted></View><Ionicons name="chevron-forward-circle" size={27} color={theme.accent}/></View>
    <Muted>VIEW TOURNAMENT RESULTS</Muted>
   </Card>
  </Pressable>):<Card><Muted>{translate("results.empty")}</Muted></Card>}
  {error?<Text style={s.error}>{error}</Text>:null}
  <Modal visible={!!selectedTournamentId} transparent animationType="fade" onRequestClose={()=>setSelectedTournamentId(null)}>
   <View style={{flex:1,backgroundColor:"rgba(0,0,0,.82)",justifyContent:"center",padding:16}}>
    <View style={{maxHeight:"86%",backgroundColor:"#101A2B",borderRadius:22,borderWidth:1,borderColor:"rgba(255,255,255,.12)",padding:18}}>
     <View style={[s.between,{marginBottom:14}]}>
      <View style={{flex:1,paddingRight:10}}><Muted>TOURNAMENT RESULTS</Muted><Subheading>{selectedTournament?.tournament_title??"Tournament"}</Subheading></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Close tournament results" onPress={()=>setSelectedTournamentId(null)} style={{padding:6}}><Ionicons name="close-circle" size={25} color="#FFFFFF"/></Pressable>
     </View>
     {detailLoading?<ActivityIndicator color={theme.accent}/>:detailRows.length?<ScrollView showsVerticalScrollIndicator={false}>
      {detailRows.map(row=><View key={row.id} style={{padding:13,marginBottom:9,borderRadius:14,backgroundColor:"#0B1221",borderWidth:1,borderColor:"rgba(255,255,255,.09)"}}>
       <View style={s.between}><Text style={{color:theme.gold,fontSize:12,fontWeight:"900",letterSpacing:.8}}>{placeLabel(row.rank)}</Text><Text style={s.prize}>{money(row.prize_amount*100)}</Text></View>
       <Subheading>{row.team_name||row.participant_name}</Subheading>
       {row.team_name?<Muted>{row.participant_name}</Muted>:null}
       <Muted>{row.kills} kills · {row.points} points</Muted>
      </View>)}
     </ScrollView>:<Muted>{detailError||"No published positions are available for this tournament."}</Muted>}
     {detailError?<Text style={s.error}>{detailError}</Text>:null}
     <Button onPress={()=>setSelectedTournamentId(null)}>CLOSE</Button>
    </View>
   </View>
  </Modal>
 </Screen>;
}

type Leader={username:string;avatar_url:string|null;total_matches:number;wins:number;total_kills:number;total_points:number;total_earnings:number};
export function TopPlayersSection(){
 const {t:translate}=useLanguage();
 const [rows,setRows]=useState<Leader[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const load=useCallback(async()=>{if(!supabase){setLoading(false);return}const {data,error}=await supabase.rpc("get_public_player_leaderboard");if(error)setError(error.message);setRows((data??[]) as Leader[]);setLoading(false)},[]);useEffect(()=>{void load()},[load]);
 return <Screen onRefresh={load}><Muted>{translate("top.community")}</Muted><Heading>{translate("top.title")}</Heading>{loading?<ActivityIndicator color={theme.accent}/>:rows.length?rows.map((row,index)=><Card key={`${row.username}-${index}`}><View style={s.leaderRow}>{row.avatar_url?<Image source={{uri:row.avatar_url}} style={s.leaderAvatar}/>:<View style={s.leaderAvatarFallback}><Text style={s.leaderInitial}>{row.username.slice(0,1).toUpperCase()}</Text></View>}<View style={s.leaderCopy}><View style={s.between}><Subheading>#{index+1} {row.username}</Subheading><Text style={s.prize}>{money(row.total_earnings*100)}</Text></View><Muted>{row.total_matches} matches · {row.wins} wins · {row.total_kills} kills · {row.total_points} points</Muted></View></View></Card>):<Card><Muted>Leaderboard will appear after verified tournament results are linked to player accounts.</Muted></Card>}{error?<Text style={s.error}>{error}</Text>:null}</Screen>;
}


export function InviteFriendsSection(){
 const {language}=useLanguage();
 const [loading,setLoading]=useState(true),[error,setError]=useState(""),[code,setCode]=useState(""),[count,setCount]=useState(0);
 const [inviterReward,setInviterReward]=useState(10),[referredReward,setReferredReward]=useState(5);
 const load=useCallback(async()=>{
  if(!supabase){setLoading(false);setError("App connection is not configured.");return}
  const {data:user}=await supabase.auth.getUser();
  if(!user.user){setError("Sign in to invite friends.");setLoading(false);return}
  const [profile,rewards,settings]=await Promise.all([
   supabase.from("player_profiles").select("referral_code").eq("user_id",user.user.id).maybeSingle(),
   supabase.from("referral_rewards").select("id",{count:"exact",head:true}).eq("inviter_user_id",user.user.id),
   supabase.from("website_settings").select("key,value").in("key",["referral_inviter_reward_bdt","referral_referred_reward_bdt"])
  ]);
  if(profile.error||rewards.error||settings.error)setError(profile.error?.message||rewards.error?.message||settings.error?.message||"Unable to load referral details.");
  const configured=Object.fromEntries((settings.data??[]).map((row:{key:string;value:string})=>[row.key,Number(row.value)]));
  setInviterReward(Number.isFinite(configured.referral_inviter_reward_bdt)?configured.referral_inviter_reward_bdt:10);
  setReferredReward(Number.isFinite(configured.referral_referred_reward_bdt)?configured.referral_referred_reward_bdt:5);
  setCode(profile.data?.referral_code??"");
  setCount(rewards.count??0);
  setLoading(false);
 },[]);
 useEffect(()=>{void load()},[load]);
 const invite=async()=>{
  if(!code)return;
  const message=language==="bn"?"BANGLAR TOURNAMENTS-এ যোগ দিয়ে Free Fire টুর্নামেন্ট খেলুন!\nরেফারেল কোড: "+code+"\nঅ্যাপ খুলুন: banglartournaments://register?ref="+code+"\nডাউনলোড: https://ffbd-tournaments.vercel.app/download":"Join BANGLAR TOURNAMENTS and play Free Fire tournaments!\nReferral Code: "+code+"\nOpen app: banglartournaments://register?ref="+code+"\nDownload: https://ffbd-tournaments.vercel.app/download";
  await Share.share({message});
 };
 return <Screen onRefresh={load}><BackLink/><Muted>COMMUNITY REWARDS</Muted><Heading>Invite Friends</Heading>{loading?<ActivityIndicator color={theme.accent}/>:<><Card><Muted>SUCCESSFUL INVITES</Muted><Heading>{count}</Heading><Muted>Every eligible friend is counted once after account creation.</Muted></Card><Card><Subheading>{language==="bn"?"আপনার রেফারেল কোড":"Your Referral Code"}</Subheading><View style={{flexDirection:"row",alignItems:"center",gap:10}}><Text selectable style={{color:"#fff",fontSize:22,fontWeight:"900",letterSpacing:2,flex:1}}>{code||"Generating..."}</Text><CopyButton value={code} label="COPY CODE" copiedLabel="COPIED"/></View><Button onPress={()=>void invite()}>{language==="bn"?"ইনভাইট লিংক শেয়ার করুন":"SHARE INVITE LINK"}</Button></Card><Card><Subheading>{language==="bn"?"রেফারেল পুরস্কার":"Referral Rewards"}</Subheading><View style={s.between}><Text style={s.historyTitle}>{language==="bn"?"আপনার বন্ধু ইনভাইট করলে আপনি পাবেন":"You receive for inviting a friend"}</Text><Text style={s.prize}>৳{inviterReward}</Text></View><View style={s.between}><Text style={s.historyTitle}>{language==="bn"?"আপনার কোড ব্যবহার করে নতুন অ্যাকাউন্ট খুললে বন্ধু পাবে":"Your referred friend receives"}</Text><Text style={s.prize}>৳{referredReward}</Text></View><Muted>{language==="bn"?"আপনার বন্ধু সাইনআপ করলেই সে তার ওয়েলকাম রিওয়ার্ড পাবে। আপনি আপনার ইনভাইটার রিওয়ার্ড পাবেন তখনই, যখন সে প্রথমবার সফলভাবে Add Money করবে। Pending বা Rejected ডিপোজিটে রিওয়ার্ড পাবেন না। দুজনের রিওয়ার্ডই Withdraw করা যাবে না; Tournament Entry Fee-তে ব্যবহার করা যাবে।":"Your referred friend receives their welcome reward immediately after signup. You receive your inviter reward only after that friend completes their first approved wallet deposit. Pending or rejected deposits do not qualify. Both rewards are non-withdrawable and can be used for tournament entry fees."}</Muted></Card></>}{error?<Text style={s.error}>{error}</Text>:null}</Screen>;
}

type WalletRequestRow={id:string;amount_paisa:number;payment_method:string;status:string;created_at:string};
type WalletMethod="bKash"|"Nagad"|"Rocket";
const walletMethods:WalletMethod[]=["bKash","Nagad","Rocket"];
function WalletMethodPicker({value,onChange}:{value:WalletMethod;onChange:(value:WalletMethod)=>void}){
 return <View style={{flexDirection:"row",gap:8}}>{walletMethods.map(method=><Pressable key={method} onPress={()=>onChange(method)} style={{flex:1,padding:11,borderRadius:10,alignItems:"center",borderWidth:1,borderColor:value===method?theme.accent:theme.border,backgroundColor:value===method?"rgba(255,92,0,.14)":"#0B1221"}}><Text style={{color:value===method?theme.accent:theme.muted,fontWeight:"800"}}>{method}</Text></Pressable>)}</View>;
}
const walletStatusLabel=(status:string)=>status==="approved"||status==="confirmed"||status==="completed"?"CONFIRMED":status==="rejected"||status==="failed"||status==="cancelled"?"REJECTED":"PENDING";

function WalletSuccessModal({visible,title,message,onClose}:{visible:boolean;title:string;message:string;onClose:()=>void}){
 return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
  <View style={s.successBackdrop}>
   <View style={s.successModal}>
    <View style={s.successHeader}>
     <View style={s.successIcon}><Ionicons name="checkmark-circle" size={25} color="#22C55E"/></View>
     <View style={{flex:1}}><Text style={s.successEyebrow}>TRANSACTION SUCCESSFUL</Text><Text style={s.successTitle}>{title}</Text></View>
     <Pressable onPress={onClose} accessibilityLabel="Close success notice"><Ionicons name="close-circle" size={24} color="#94A3B8"/></Pressable>
    </View>
    <Text style={s.successMessage}>{message}</Text>
    <Pressable onPress={onClose} style={s.successButton}><Text style={s.successButtonText}>ঠিক আছে</Text></Pressable>
   </View>
  </View>
 </Modal>;
}


export function AddMoneySection(){
 const {language}=useLanguage();
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [amount,setAmount]=useState(""),[sender,setSender]=useState(""),[reference,setReference]=useState("");
 const [method,setMethod]=useState<WalletMethod>("bKash"),[accounts,setAccounts]=useState<Record<WalletMethod,string>>({bKash:"",Nagad:"",Rocket:""});
 const [requests,setRequests]=useState<WalletRequestRow[]>([]),[successPopup,setSuccessPopup]=useState<{title:string;message:string}|null>(null);
 const money=(p:number)=>"৳"+(Number(p||0)/100).toLocaleString("en-BD",{minimumFractionDigits:2,maximumFractionDigits:2});
 const load=useCallback(async()=>{
  if(!supabase){setLoading(false);setError("App connection is not configured.");return}
  setLoading(true);setError("");
  const {data:user}=await supabase.auth.getUser();
  if(!user.user){setError("Sign in to add money.");setLoading(false);return}
  const [settings,deposits]=await Promise.all([
   supabase.from("website_settings").select("key,value").in("key",["payment_bkash_number","payment_nagad_number","payment_rocket_number"]),
   supabase.from("wallet_deposit_requests").select("id,amount_paisa,payment_method,status,created_at").eq("user_id",user.user.id).order("created_at",{ascending:false}).limit(10)
  ]);
  if(settings.error||deposits.error)setError(settings.error?.message||deposits.error?.message||"Unable to load add money details.");
  const configured=Object.fromEntries((settings.data??[]).map((row:{key:string;value:string})=>[row.key==="payment_bkash_number"?"bKash":row.key==="payment_nagad_number"?"Nagad":"Rocket",row.value]));
  setAccounts({bKash:String(configured.bKash??""),Nagad:String(configured.Nagad??""),Rocket:String(configured.Rocket??"")});
  setRequests((deposits.data??[]) as WalletRequestRow[]);
  setLoading(false);
 },[]);
 useEffect(()=>{void load()},[load]);
 useEffect(()=>{
  let userId:string|undefined;
  let channel:ReturnType<NonNullable<typeof supabase>["channel"]>|undefined;
  let active=true;
  const connect=async()=>{
   if(!supabase)return;
   const response=await supabase.auth.getUser();
   userId=response?.data.user?.id;
   if(!active||!userId||!supabase)return;
   channel=supabase.channel("wallet-request-status-"+userId)
    .on("postgres_changes",{event:"UPDATE",schema:"public",table:"wallet_deposit_requests",filter:"user_id=eq."+userId},payload=>{
     const next=payload.new as WalletRequestRow;
     if(next.status==="approved"){
      setSuccessPopup({title:language==="bn"?"টাকা যোগ সফল হয়েছে":"Add Money Successful",message:language==="bn"?"আপনার ওয়ালেটে টাকা যোগ করা হয়েছে।":"Your wallet has been credited successfully."});
      void load();
     }else if(next.status==="rejected"){
      Alert.alert(language==="bn"?"Add Money অনুরোধ বাতিল":"Add Money Request Rejected",language==="bn"?"আপনার অনুরোধটি অনুমোদিত হয়নি।":"Your Add Money request was not approved.");
      void load();
     }
    })
    .subscribe();
  };
  void connect();
  return()=>{active=false;if(channel&&supabase)void supabase.removeChannel(channel)};
 },[load,language]);

 const submit=async()=>{
  setError("");setNotice("");
  const value=Number(amount);
  if(!supabase||!Number.isFinite(value)||value<=0||!sender.trim()||!reference.trim()){setError("Enter a valid amount, sender number and transaction reference.");return}
  if(!accounts[method].trim()){setError("This payment method is not configured yet. Please contact admin.");return}
  setBusy(true);
  const {error}=await supabase.rpc("submit_wallet_deposit",{p_amount_paisa:Math.round(value*100),p_payment_method:method,p_sender_number:sender.trim(),p_transaction_reference:reference.trim()});
  setBusy(false);
  if(error){setError(error.message);return}
  setNotice(language==="bn"?"আপনার Add Money অনুরোধ জমা হয়েছে। অ্যাডমিন যাচাই করলে ব্যালেন্স যোগ হবে।":"Add Money request submitted. Your balance will update after admin verification.");
  setAmount("");setSender("");setReference("");await load();
 };
 return <Screen onRefresh={load}><BackLink/><Muted>{language==="bn"?"ওয়ালেটে টাকা যোগ করুন":"WALLET TOP-UP"}</Muted><Heading>{language==="bn"?"Add Money":"Add Money"}</Heading>
  <Card><Subheading>{language==="bn"?"পেমেন্ট পদ্ধতি নির্বাচন করুন":"Choose payment method"}</Subheading><WalletMethodPicker value={method} onChange={setMethod}/>
   <View style={s.room}><Text style={s.roomText}>{language==="bn"?"এই নম্বরে টাকা পাঠান":"SEND MONEY TO"} · {method}</Text><View style={s.between}><Text selectable style={s.roomText}>{accounts[method]||"Admin has not configured this number yet."}</Text>{accounts[method]?<CopyButton value={accounts[method]} label="COPY" copiedLabel="COPIED"/>:null}</View></View>
   <TextInput style={s.input} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="Amount (BDT)" placeholderTextColor={theme.muted}/>
   <TextInput style={s.input} value={sender} onChangeText={setSender} keyboardType="phone-pad" placeholder="Your sender number" placeholderTextColor={theme.muted}/>
   <TextInput style={s.input} value={reference} onChangeText={setReference} autoCapitalize="characters" placeholder="Transaction ID" placeholderTextColor={theme.muted}/>
   <Button loading={busy} disabled={!accounts[method].trim()} onPress={()=>void submit()}>{language==="bn"?"Add Money অনুরোধ পাঠান":"SUBMIT ADD MONEY REQUEST"}</Button>
  </Card>
  {error?<Text style={s.error}>{error}</Text>:null}{notice?<Text style={s.success}>{notice}</Text>:null}
  <Card><Subheading>{language==="bn"?"Add Money অনুরোধসমূহ":"ADD MONEY REQUESTS"}</Subheading>{loading?<ActivityIndicator color={theme.accent}/>:requests.length?requests.map(row=><View key={row.id} style={s.historyRow}><View style={s.historyCopy}><Text style={s.historyTitle}>{row.payment_method} · {money(row.amount_paisa)}</Text><Text style={s.date}>{date(row.created_at)}</Text></View><Text style={[s.status,{color:statusColor(row.status)}]}>{walletStatusLabel(row.status)}</Text></View>):<Muted>{language==="bn"?"এখনো কোনো অনুরোধ নেই।":"No Add Money requests yet."}</Muted>}</Card>
  <WalletSuccessModal visible={Boolean(successPopup)} title={successPopup?.title??""} message={successPopup?.message??""} onClose={()=>setSuccessPopup(null)}/>
 </Screen>;
}

export function WithdrawSection(){
 const {language}=useLanguage();
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [available,setAvailable]=useState(0),[amount,setAmount]=useState(""),[recipient,setRecipient]=useState(""),[method,setMethod]=useState<WalletMethod>("bKash"),[requests,setRequests]=useState<WalletRequestRow[]>([]),[successPopup,setSuccessPopup]=useState<{title:string;message:string}|null>(null);
 const money=(p:number)=>"৳"+(Number(p||0)/100).toLocaleString("en-BD",{minimumFractionDigits:2,maximumFractionDigits:2});
 const load=useCallback(async()=>{
  if(!supabase){setLoading(false);setError("App connection is not configured.");return}
  setLoading(true);setError("");
  const {data:user}=await supabase.auth.getUser();
  if(!user.user){setError("Sign in to withdraw.");setLoading(false);return}
  const [account,withdrawals]=await Promise.all([
   supabase.from("wallet_accounts").select("winning_balance_paisa").eq("user_id",user.user.id).maybeSingle(),
   supabase.from("wallet_withdrawal_requests").select("id,amount_paisa,payment_method,status,created_at").eq("user_id",user.user.id).order("created_at",{ascending:false}).limit(20)
  ]);
  if(account.error||withdrawals.error)setError(account.error?.message||withdrawals.error?.message||"Unable to load withdrawal details.");
  setAvailable(Number(account.data?.winning_balance_paisa??0));setRequests((withdrawals.data??[]) as WalletRequestRow[]);setLoading(false);
 },[]);
 useEffect(()=>{void load()},[load]);
 useEffect(()=>{
  let userId:string|undefined;
  let channel:ReturnType<NonNullable<typeof supabase>["channel"]>|undefined;
  let active=true;
  const connect=async()=>{
   if(!supabase)return;
   const {data}=await supabase.auth.getUser();
   userId=data.user?.id;
   if(!active||!userId||!supabase)return;
   channel=supabase.channel("withdraw-request-status-"+userId)
    .on("postgres_changes",{event:"UPDATE",schema:"public",table:"wallet_withdrawal_requests",filter:"user_id=eq."+userId},payload=>{
     const next=payload.new as WalletRequestRow;
     if(next.status==="approved"){
      setSuccessPopup({title:language==="bn"?"Withdraw সফল হয়েছে":"Withdrawal Successful",message:language==="bn"?"আপনার Withdraw অনুরোধ অনুমোদিত হয়েছে।":"Your withdrawal request has been approved."});
      void load();
     }else if(next.status==="rejected"){
      Alert.alert(language==="bn"?"Withdraw অনুরোধ বাতিল":"Withdrawal Request Rejected",language==="bn"?"আপনার Withdraw অনুরোধটি অনুমোদিত হয়নি।":"Your withdrawal request was not approved.");
      void load();
     }
    })
    .subscribe();
  };
  void connect();
  return()=>{active=false;if(channel&&supabase)void supabase.removeChannel(channel)};
 },[load,language]);

 const submit=async()=>{
  setError("");setNotice("");
  const value=Number(amount);
  if(!supabase||!Number.isFinite(value)||value<100||!recipient.trim()){setError("Minimum withdrawal is ৳100. Enter a valid recipient number.");return}
  if(Math.round(value*100)>available){setError("You can withdraw only your tournament winnings.");return}
  setBusy(true);
  const {error}=await supabase.rpc("request_wallet_withdrawal",{p_amount_paisa:Math.round(value*100),p_payment_method:method,p_recipient_number:recipient.trim()});
  setBusy(false);
  if(error){setError(error.message);return}
  setNotice(language==="bn"?"উইথড্র অনুরোধ জমা হয়েছে। অ্যাডমিন যাচাই করবেন।":"Withdrawal request submitted. Admin will review it.");
  setAmount("");setRecipient("");await load();
 };
 return <Screen onRefresh={load}><BackLink/><Muted>{language==="bn"?"শুধু টুর্নামেন্ট জেতার টাকা":"TOURNAMENT WINNINGS ONLY"}</Muted><Heading>{language==="bn"?"Withdraw":"Withdraw"}</Heading>
  <Card><Muted>{language==="bn"?"উত্তোলনযোগ্য জেতার টাকা":"AVAILABLE TO WITHDRAW"}</Muted><Heading>{loading?"…":money(available)}</Heading><Muted>{language==="bn"?"জমা বা রেফারেল টাকা তোলা যাবে না। টুর্নামেন্টে জিতে পাওয়া টাকা থেকেই উত্তোলন করা যাবে।":"Deposits and referral rewards cannot be withdrawn. Only verified tournament winnings are withdrawable."}</Muted></Card>
  <Card><Subheading>{language==="bn"?"উইথড্র অনুরোধ":"WITHDRAWAL REQUEST"}</Subheading><WalletMethodPicker value={method} onChange={setMethod}/>
   <TextInput style={s.input} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="Amount (minimum ৳100)" placeholderTextColor={theme.muted}/>
   <TextInput style={s.input} value={recipient} onChangeText={setRecipient} keyboardType="phone-pad" placeholder={`Enter your ${method} number`} placeholderTextColor={theme.muted}/>
   <Button loading={busy} disabled={available<10000} onPress={()=>void submit()}>{language==="bn"?"উইথড্র অনুরোধ পাঠান":"REQUEST WITHDRAWAL"}</Button>
  </Card>
  {error?<Text style={s.error}>{error}</Text>:null}{notice?<Text style={s.success}>{notice}</Text>:null}
  <Card><Subheading>{language==="bn"?"উইথড্র স্ট্যাটাস":"WITHDRAWAL STATUS"}</Subheading>{loading?<ActivityIndicator color={theme.accent}/>:requests.length?requests.map(row=><View key={row.id} style={s.historyRow}><View style={s.historyCopy}><Text style={s.historyTitle}>{row.payment_method} · {money(row.amount_paisa)}</Text><Text style={s.date}>{date(row.created_at)}</Text></View><Text style={[s.status,{color:statusColor(row.status)}]}>{walletStatusLabel(row.status)}</Text></View>):<Muted>{language==="bn"?"এখনো কোনো উইথড্র অনুরোধ নেই।":"No withdrawal requests yet."}</Muted>}</Card>
  <WalletSuccessModal visible={Boolean(successPopup)} title={successPopup?.title??""} message={successPopup?.message??""} onClose={()=>setSuccessPopup(null)}/>
 </Screen>;
}

export function TransactionHistorySection(){
 const {language}=useLanguage();
 const [loading,setLoading]=useState(true),[error,setError]=useState("");
 const [rows,setRows]=useState<{id:string;transaction_type:string;direction:string;amount_paisa:number;status:string;description:string|null;created_at:string}[]>([]);
 const money=(p:number)=>"৳"+(Number(p||0)/100).toLocaleString("en-BD",{minimumFractionDigits:2,maximumFractionDigits:2});
 const load=useCallback(async()=>{
  if(!supabase){setLoading(false);setError("App connection is not configured.");return}
  setLoading(true);setError("");
  const {data:user}=await supabase.auth.getUser();
  if(!user.user){setError("Sign in to view transaction history.");setLoading(false);return}
  const {data,error}=await supabase.from("wallet_transactions").select("id,transaction_type,direction,amount_paisa,status,description,created_at").eq("user_id",user.user.id).order("created_at",{ascending:false}).limit(100);
  if(error)setError(error.message);setRows((data??[]) as typeof rows);setLoading(false);
 },[]);
 useEffect(()=>{void load()},[load]);
 return <Screen onRefresh={load}><BackLink/><Muted>{language==="bn"?"ওয়ালেট কার্যক্রম":"WALLET ACTIVITY"}</Muted><Heading>{language==="bn"?"Transaction History":"Transaction History"}</Heading>
  {loading?<ActivityIndicator color={theme.accent}/>:rows.length?rows.map(row=><Card key={row.id}><View style={s.between}><View style={{flex:1,gap:4}}><Subheading>{row.description||row.transaction_type.replaceAll("_"," ")}</Subheading><Muted>{date(row.created_at)} · {row.status.toUpperCase()}</Muted></View><Text style={{color:row.direction==="credit"?"#22C55E":"#F87171",fontWeight:"900"}}>{row.direction==="credit"?"+":"−"}{money(row.amount_paisa)}</Text></View></Card>):<Card><Muted>{language==="bn"?"কোনো লেনদেনের ইতিহাস নেই।":"No transactions yet."}</Muted></Card>}
  {error?<Text style={s.error}>{error}</Text>:null}
 </Screen>;
}

export function PlayerCareerSection(){
 const [loading,setLoading]=useState(true),[error,setError]=useState("");
 const [matches,setMatches]=useState(0),[earnings,setEarnings]=useState(0),[wins,setWins]=useState(0);
 const load=useCallback(async()=>{
  if(!supabase){setLoading(false);setError("App connection is not configured.");return}
  setLoading(true);setError("");
  const {data:user,error:userError}=await supabase.auth.getUser();
  if(userError||!user.user){setError("Sign in to view your Player Career.");setMatches(0);setEarnings(0);setWins(0);setLoading(false);return}
  const [resultsResult, matchesResult]=await Promise.all([
   supabase.from("tournament_results").select("prize_amount,rank,finalized_at").eq("user_id",user.user.id).not("finalized_at","is",null),
   supabase.from("tournament_participants").select("id",{count:"exact",head:true}).eq("user_id",user.user.id).in("status",["registered","confirmed"])
  ]);
  if(resultsResult.error||matchesResult.error){setError(resultsResult.error?.message||matchesResult.error?.message||"Unable to load career statistics.");setLoading(false);return}
  const verified=resultsResult.data??[];
  setMatches(matchesResult.count??0);
  setEarnings(verified.reduce((sum,row)=>sum+Number(row.prize_amount||0),0));
  setWins(verified.filter(row=>Number(row.rank)===1).length);
  setLoading(false);
 },[]);
 useEffect(()=>{void load()},[load]);
 return <Screen onRefresh={load}><BackLink/><Muted>PLAYER PERFORMANCE</Muted><Heading>Player Career</Heading>{loading?<ActivityIndicator color={theme.accent}/>:<>
  <View style={{flexDirection:"row",gap:10}}>
   <View style={{flex:1}}><Card><Ionicons name="game-controller-outline" size={22} color={theme.accent}/><Text style={{color:"#fff",fontSize:25,fontWeight:"900",marginTop:8}}>{matches}</Text><Muted>MATCHES PLAYED</Muted></Card></View>
   <View style={{flex:1}}><Card><Ionicons name="wallet-outline" size={22} color={theme.gold}/><Text style={{color:theme.gold,fontSize:23,fontWeight:"900",marginTop:8}}>{money(earnings*100)}</Text><Muted>TOTAL EARNINGS</Muted></Card></View>
  </View>
  <Card><View style={s.between}><Subheading>Verified wins</Subheading><Text style={s.prize}>{wins}</Text></View><Muted>Statistics count only admin-finalized tournament results linked to your account.</Muted></Card>
 </>}{error?<Text style={s.error}>{error}</Text>:null}</Screen>;
}

export function RulesSection(){
 const {language}=useLanguage();
 const defaultEn="Play fairly. Do not use hacks, cheats, emulators or teaming. Follow tournament room instructions. Admin decisions after result review are final.";
 const defaultBn="সবার সঙ্গে ন্যায্যভাবে খেলুন। হ্যাক, চিট, এমুলেটর বা অন্যায়ভাবে দলবদ্ধ হওয়া নিষিদ্ধ। টুর্নামেন্ট রুমের নির্দেশনা মেনে চলুন। ফলাফল যাচাইয়ের পর অ্যাডমিনের সিদ্ধান্ত চূড়ান্ত।";
 const [rules,setRules]=useState(language==="bn"?defaultBn:defaultEn);
 useEffect(()=>{let active=true;const load=async()=>{if(!supabase)return;const key=language==="bn"?"platform_rules_bn":"platform_rules";const {data}=await supabase.from("website_settings").select("value").eq("key",key).maybeSingle();if(active)setRules(data?.value||(language==="bn"?defaultBn:defaultEn))};void load();return()=>{active=false}},[language]);
 return <Screen><Muted>{language==="bn"?"ন্যায্য খেলাই প্রথম":"FAIR PLAY FIRST"}</Muted><Heading>{language==="bn"?"সব নিয়ম":"All Rules"}</Heading><Card>{rules.split(/\n+/).filter(Boolean).map((rule,i)=><Text key={i} style={s.rule}>{i+1}. {rule}</Text>)}</Card></Screen>;
}

export function SupportSection(){
 return <Screen><BackLink/><Muted>HELP & COMMUNITY</Muted><Heading>Support</Heading><Card><Subheading>Need help?</Subheading><Muted>Contact the BANGLAR TOURNAMENTS team through any of our official channels.</Muted><Button onPress={()=>void Linking.openURL(BRAND.social.facebook)}>OPEN FACEBOOK</Button><Button onPress={()=>void Linking.openURL(BRAND.social.telegram)}>CONTACT ON TELEGRAM</Button><Button onPress={()=>void Linking.openURL(BRAND.social.whatsapp)}>JOIN WHATSAPP SUPPORT</Button><Button onPress={()=>void Linking.openURL("https://www.youtube.com/@banglaryournament520")}>OPEN YOUTUBE CHANNEL</Button></Card></Screen>;
}

export function DeveloperSection(){
 return <Screen><Muted>ABOUT THE PLATFORM</Muted><Heading>Developer Profile</Heading><Card><Subheading>{BRAND.name}</Subheading><Muted>Bangladesh Free Fire tournament community platform.</Muted><Button onPress={()=>void Linking.openURL(BRAND.social.facebook)}>OPEN FACEBOOK</Button><Button onPress={()=>void Linking.openURL(BRAND.social.telegram)}>CONTACT ON TELEGRAM</Button></Card></Screen>;
}

type NotificationRow={id:string;title:string;body:string;notification_type:string;read_at:string|null;created_at:string};
export function NotificationsSection(){
 const [rows,setRows]=useState<NotificationRow[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const load=useCallback(async()=>{if(!supabase){setLoading(false);return}const {data:user}=await supabase.auth.getUser();if(!user.user){setError("Sign in to view notifications.");setLoading(false);return}const {data,error}=await supabase.from("player_notifications").select("id,title,body,notification_type,read_at,created_at").eq("user_id",user.user.id).order("created_at",{ascending:false}).limit(100);if(error)setError(error.message);setRows((data??[]) as NotificationRow[]);setLoading(false)},[]);
 useEffect(()=>{void load()},[load]);
 const markRead=async(id:string)=>{if(!supabase)return;const {error}=await supabase.from("player_notifications").update({read_at:new Date().toISOString()}).eq("id",id);if(error){setError(error.message);return}setRows(v=>v.map(n=>n.id===id?{...n,read_at:new Date().toISOString()}:n))};
 return <Screen onRefresh={load}><Muted>PLAYER UPDATES</Muted><Heading>Notifications</Heading>{loading?<ActivityIndicator color={theme.accent}/>:rows.length?rows.map(row=><Pressable key={row.id} onPress={()=>!row.read_at&&void markRead(row.id)}><Card><View style={s.between}><Subheading>{row.title}</Subheading><Text style={[s.status,{color:row.read_at?theme.muted:theme.accent}]}>{row.read_at?"READ":"NEW"}</Text></View><Muted>{row.body}</Muted><Muted>{date(row.created_at)}</Muted></Card></Pressable>):<Card><Muted>You are all caught up. No notifications yet.</Muted></Card>}{error?<Text style={s.error}>{error}</Text>:null}</Screen>;
}

const s=StyleSheet.create({matchModalBackdrop:{flex:1,backgroundColor:"rgba(0,0,0,.78)",justifyContent:"center",padding:18},matchModalCard:{borderRadius:18,borderWidth:1,borderColor:theme.border,backgroundColor:theme.surface,padding:18,gap:12},matchCountdown:{color:theme.accent,fontSize:30,fontWeight:"900",textAlign:"center",fontVariant:["tabular-nums"]},successBackdrop:{flex:1,backgroundColor:"rgba(0,0,0,.82)",justifyContent:"center",padding:20},successModal:{backgroundColor:"#101B2D",borderRadius:20,borderWidth:1,borderColor:"rgba(255,255,255,.14)",padding:18,gap:16},successHeader:{flexDirection:"row",alignItems:"center",gap:11},successIcon:{width:44,height:44,borderRadius:14,backgroundColor:"rgba(34,197,94,.13)",alignItems:"center",justifyContent:"center"},successEyebrow:{color:"#22C55E",fontSize:9,fontWeight:"900",letterSpacing:1.5},successTitle:{color:"#fff",fontSize:17,fontWeight:"900",marginTop:3},successMessage:{color:"#E5EAF2",fontSize:13,lineHeight:21},successButton:{minHeight:46,borderRadius:12,backgroundColor:theme.accent,alignItems:"center",justifyContent:"center"},successButtonText:{color:"#fff",fontSize:13,fontWeight:"900"},leaderRow:{flexDirection:"row",alignItems:"center",gap:12},leaderAvatar:{width:48,height:48,borderRadius:24,backgroundColor:theme.backgroundAlt},leaderAvatarFallback:{width:48,height:48,borderRadius:24,backgroundColor:"rgba(255,92,0,.15)",alignItems:"center",justifyContent:"center"},leaderInitial:{color:theme.accent,fontSize:20,fontWeight:"900"},leaderCopy:{flex:1,gap:5},input:{minHeight:46,borderWidth:1,borderColor:theme.border,borderRadius:11,paddingHorizontal:13,color:"#fff",backgroundColor:"#0B1221"},error:{color:"#FCA5A5",fontSize:13},success:{color:"#86EFAC",fontSize:13},between:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8},status:{fontSize:10,fontWeight:"900"},historyRow:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12,paddingVertical:11,borderBottomWidth:1,borderBottomColor:theme.border},historyCopy:{flex:1,gap:4},historyTitle:{color:"#fff",fontSize:12,fontWeight:"800"},date:{color:theme.muted,fontSize:10},prize:{color:theme.gold,fontSize:14,fontWeight:"900"},room:{padding:12,borderRadius:10,backgroundColor:"#0B1221",gap:6},roomText:{color:"#fff",fontSize:12,fontWeight:"800"},rule:{color:"#E2E8F0",fontSize:13,lineHeight:21,paddingVertical:4}});
