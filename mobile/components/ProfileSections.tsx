import {useCallback,useEffect,useState} from "react";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import {router} from "expo-router";
import {ActivityIndicator,Image,Linking,Pressable,Share,StyleSheet,TextInput,View} from "react-native";
import {Ionicons} from "@expo/vector-icons";
import {TranslatedText as Text} from "@/components/TranslatedText";
import {Card,Heading,Muted,Subheading,Button} from "@/components/UI";
import {Screen} from "@/components/Screen";
import {supabase} from "@/lib/supabase";
import {theme} from "@/lib/theme";
import {BRAND} from "@/lib/brand";
import {useLanguage} from "@/lib/i18n";

function BackLink(){return <Pressable onPress={()=>router.replace("/(tabs)/account")} style={{alignSelf:"flex-start",paddingVertical:4}}><Text style={{color:theme.accent,fontSize:12,fontWeight:"900"}}>← BACK TO PROFILE</Text></Pressable>};
const money=(paisa:number)=>"৳"+(Number(paisa||0)/100).toLocaleString("en-BD",{maximumFractionDigits:2});
const date=(value:string)=>new Date(value).toLocaleString("en-GB",{timeZone:"Asia/Dhaka"});
const statusColor=(status:string)=>status==="confirmed"||status==="live"||status==="completed"?"#22C55E":status==="rejected"||status==="cancelled"?"#F87171":"#FBBF24";

export function PlayerProfileSection(){
 const {t}=useLanguage();
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [userId,setUserId]=useState("");const [email,setEmail]=useState("");const [username,setUsername]=useState("");const [phone,setPhone]=useState("");const [gameUid,setGameUid]=useState("");const [avatarUrl,setAvatarUrl]=useState("");const [newEmail,setNewEmail]=useState("");const [newPassword,setNewPassword]=useState("");
 const load=useCallback(async()=>{if(!supabase){setLoading(false);setError("App connection is not configured.");return}setLoading(true);const {data,error}=await supabase.auth.getUser();if(error||!data.user){setError("Please sign in to edit your profile.");setLoading(false);return}setUserId(data.user.id);setEmail(data.user.email??"");setNewEmail(data.user.email??"");const [profile,privateProfile]=await Promise.all([supabase.from("player_profiles").select("username,game_uid,avatar_url").eq("user_id",data.user.id).maybeSingle(),supabase.from("player_private_profiles").select("phone_number").eq("user_id",data.user.id).maybeSingle()]);if(profile.error||privateProfile.error)setError(profile.error?.message||privateProfile.error?.message||"Unable to load profile.");setUsername(profile.data?.username??"");setGameUid(profile.data?.game_uid??"");setAvatarUrl(profile.data?.avatar_url??"");setPhone(privateProfile.data?.phone_number??"");setLoading(false)},[]);
 useEffect(()=>{void load()},[load]);
 const saveProfile=async()=>{if(!supabase||!userId)return;setError("");setNotice("");if(username.trim().length<3){setError("Username must contain at least 3 characters.");return}setBusy(true);const [p,pp]=await Promise.all([supabase.from("player_profiles").update({username:username.trim(),game_uid:gameUid.trim()||null,avatar_url:avatarUrl.trim()||null,updated_at:new Date().toISOString()}).eq("user_id",userId),supabase.from("player_private_profiles").upsert({user_id:userId,phone_number:phone.trim()||null},{onConflict:"user_id"})]);setBusy(false);if(p.error||pp.error){setError(p.error?.message||pp.error?.message||"Unable to save profile.");return}setNotice("Player profile updated.")};
 const chooseAvatar=async()=>{
  if(!supabase||!userId)return;
  setError("");setNotice("");
  const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
  if(!permission.granted){setError("Allow photo library access to choose a profile photo.");return}
  const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],allowsEditing:true,aspect:[1,1],quality:0.85});
  if(result.canceled||!result.assets[0])return;
  const asset=result.assets[0];
  if(asset.fileSize&&asset.fileSize>5*1024*1024){setError("Choose an image smaller than 5 MB.");return}
  setBusy(true);
  try{
   const response=await fetch(asset.uri);
   const blob=await response.blob();
   const mime=asset.mimeType??"image/jpeg";
   const extension=mime==="image/png"?"png":mime==="image/webp"?"webp":"jpg";
   const path=userId+"/avatar."+extension;
   const {error:uploadError}=await supabase.storage.from("player-avatars").upload(path,blob,{upsert:true,contentType:mime});
   if(uploadError)throw uploadError;
   const {data:publicData}=supabase.storage.from("player-avatars").getPublicUrl(path);
   const {error:saveError}=await supabase.from("player_profiles").update({avatar_url:publicData.publicUrl,updated_at:new Date().toISOString()}).eq("user_id",userId);
   if(saveError)throw saveError;
   setAvatarUrl(publicData.publicUrl);
   setNotice("Profile photo updated.");
  }catch(cause){setError(cause instanceof Error?cause.message:"Unable to upload profile photo.")}
  finally{setBusy(false)}
 };
 const saveEmail=async()=>{if(!supabase||!newEmail.trim())return;setError("");setNotice("");setBusy(true);const {error}=await supabase.auth.updateUser({email:newEmail.trim()});setBusy(false);if(error){setError(error.message);return}setNotice("Email change requested. Confirm it from your inbox if Supabase requires verification.")};
 const savePassword=async()=>{if(!supabase||newPassword.length<8){setError("New password must contain at least 8 characters.");return}setError("");setNotice("");setBusy(true);const {error}=await supabase.auth.updateUser({password:newPassword});setBusy(false);if(error){setError(error.message);return}setNewPassword("");setNotice("Password updated successfully.")};
 return <Screen onRefresh={load}><BackLink/><Muted>PLAYER ACCOUNT</Muted><Heading>My Profile</Heading>{loading?<ActivityIndicator color={theme.accent}/>:<><Card><Subheading>Personal details</Subheading><Muted>Signed in as {email}</Muted><TextInput style={s.input} value={username} onChangeText={setUsername} placeholder={t("profile.usernamePlaceholder")} placeholderTextColor={theme.muted}/><TextInput style={s.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder={t("profile.phonePlaceholder")} placeholderTextColor={theme.muted}/><TextInput style={s.input} value={gameUid} onChangeText={setGameUid} placeholder={t("profile.uidPlaceholder")} placeholderTextColor={theme.muted}/>{avatarUrl?<Image source={{uri:avatarUrl}} style={s.avatarPreview}/>:null}<Button loading={busy} onPress={chooseAvatar}>CHOOSE PROFILE PHOTO</Button><Button loading={busy} onPress={saveProfile}>SAVE PROFILE</Button></Card><Card><Subheading>Change email</Subheading><TextInput style={s.input} value={newEmail} onChangeText={setNewEmail} autoCapitalize="none" keyboardType="email-address" placeholder={t("auth.newEmailPlaceholder")} placeholderTextColor={theme.muted}/><Button loading={busy} onPress={saveEmail}>UPDATE EMAIL</Button></Card><Card><Subheading>Change password</Subheading><TextInput style={s.input} value={newPassword} onChangeText={setNewPassword} secureTextEntry placeholder={t("auth.newPasswordPlaceholder")} placeholderTextColor={theme.muted}/><Button loading={busy} onPress={savePassword}>UPDATE PASSWORD</Button></Card></>}{error?<Text style={s.error}>{error}</Text>:null}{notice?<Text style={s.success}>{notice}</Text>:null}</Screen>;
}

type MatchRow={id:string;tournament_id:string;display_name:string;team_name:string|null;game_uid:string|null;status:string;created_at:string;tournaments:{title:string;slug:string;status:string;start_at:string;end_at:string|null}|null};
export function MyMatchesSection(){
 const {t:translate}=useLanguage();
 const [rows,setRows]=useState<MatchRow[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[rooms,setRooms]=useState<Record<string,{room_id:string|null;room_password:string|null}>>({}),[copiedRoom,setCopiedRoom]=useState<string|null>(null);
 const load=useCallback(async()=>{if(!supabase){setLoading(false);return}const {data:user}=await supabase.auth.getUser();if(!user.user){setError(translate("match.signIn"));setLoading(false);return}const {data,error}=await supabase.from("tournament_participants").select("id,tournament_id,display_name,team_name,game_uid,status,created_at,tournaments(title,slug,status,start_at,end_at)").eq("user_id",user.user.id).order("created_at",{ascending:false});if(error)setError(error.message);setRows((data??[]) as unknown as MatchRow[]);setLoading(false)},[translate]);
 useEffect(()=>{void load()},[load]);
 const reveal=async(id:string)=>{if(!supabase)return;setError("");const {data,error}=await supabase.rpc("get_my_tournament_room",{p_tournament_id:id});if(error){setError(error.message);return}const row=Array.isArray(data)?data[0]:data;setRooms(v=>({...v,[id]:row??{room_id:null,room_password:null}}))};
 const copyRoom=async(value:string|null,key:string)=>{if(!value)return;try{await Clipboard.setStringAsync(value);setCopiedRoom(key)}catch{setError("Could not copy room details.")}};
 const now=Date.now();
 return <Screen onRefresh={load}><Muted>{translate("match.center").toUpperCase()}</Muted><Heading>{translate("match.title")}</Heading>{loading?<ActivityIndicator color={theme.accent}/>:rows.length?rows.map(row=>{const t=row.tournaments;const ended=!!t&&(t.status==="ended"||!!t.end_at&&new Date(t.end_at).getTime()<=now);const live=!!t&&!ended&&(t.status==="live"||(t.status==="upcoming"&&new Date(t.start_at).getTime()<=now));const upcoming=!!t&&!ended&&t.status==="upcoming"&&new Date(t.start_at).getTime()>now;return <Card key={row.id}><View style={s.between}><Subheading>{t?.title??"Tournament"}</Subheading><Text style={[s.status,{color:statusColor(ended?"ended":live?"live":row.status)}]}>{ended?"ENDED":live?"LIVE":upcoming?"UPCOMING":row.status.toUpperCase()}</Text></View><Muted>{row.display_name}{row.team_name?" · "+row.team_name:""}{row.game_uid?" · UID "+row.game_uid:""}</Muted><Muted>Start: {t?date(t.start_at):"Schedule pending"}</Muted>{t?<Button onPress={()=>void reveal(row.tournament_id)}>{translate("match.viewRoom")}</Button>:null}{rooms[row.tournament_id]?<View style={s.room}><Text style={s.roomText}>Room ID: {rooms[row.tournament_id].room_id||"Not published"}</Text>{rooms[row.tournament_id].room_id?<Pressable onPress={()=>void copyRoom(rooms[row.tournament_id].room_id,row.id+":room")}><Text style={{color:theme.accent,fontSize:10,fontWeight:"900"}}>{copiedRoom===row.id+":room"?"COPIED":"COPY ROOM ID"}</Text></Pressable>:null}<Text style={s.roomText}>Password: {rooms[row.tournament_id].room_password||"Not published"}</Text>{rooms[row.tournament_id].room_password?<Pressable onPress={()=>void copyRoom(rooms[row.tournament_id].room_password,row.id+":password")}><Text style={{color:theme.accent,fontSize:10,fontWeight:"900"}}>{copiedRoom===row.id+":password"?"COPIED":"COPY PASSWORD"}</Text></Pressable>:null}</View>:null}</Card>}) : <Card><Muted>{translate("match.empty")}</Muted></Card>}{error?<Text style={s.error}>{error}</Text>:null}</Screen>;
}

type ResultRow={id:string;participant_name:string;team_name:string|null;rank:number;kills:number;points:number;prize_amount:number;tournaments:{title:string}|null};
export function ResultsSection(){
 const {t:translate}=useLanguage();
 const [rows,setRows]=useState<ResultRow[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const load=useCallback(async()=>{if(!supabase){setLoading(false);return}const {data:user}=await supabase.auth.getUser();if(!user.user){setError("Sign in to see your results.");setLoading(false);return}const {data,error}=await supabase.from("tournament_results").select("id,participant_name,team_name,rank,kills,points,prize_amount,tournaments(title)").eq("user_id",user.user.id).order("rank",{ascending:true});if(error)setError(error.message);setRows((data??[]) as unknown as ResultRow[]);setLoading(false)},[]);useEffect(()=>{void load()},[load]);
 return <Screen onRefresh={load}><Muted>{translate("results.performance")}</Muted><Heading>{translate("results.title")}</Heading>{loading?<ActivityIndicator color={theme.accent}/>:rows.length?rows.map(row=><Card key={row.id}><View style={s.between}><Subheading>#{row.rank} {row.team_name||row.participant_name}</Subheading><Text style={s.prize}>{money(row.prize_amount*100)}</Text></View><Muted>{row.tournaments?.title??"Tournament"} · {row.kills} kills · {row.points} points</Muted></Card>):<Card><Muted>{translate("results.empty")}</Muted></Card>}{error?<Text style={s.error}>{error}</Text>:null}</Screen>;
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
 const [loading,setLoading]=useState(true),[error,setError]=useState(""),[code,setCode]=useState(""),[count,setCount]=useState(0),[referralBalance,setReferralBalance]=useState(0),[copied,setCopied]=useState(false);
 const load=useCallback(async()=>{
  if(!supabase){setLoading(false);setError("App connection is not configured.");return}
  const {data:user}=await supabase.auth.getUser();
  if(!user.user){setError("Sign in to invite friends.");setLoading(false);return}
  const [profile,rewards,wallet]=await Promise.all([
   supabase.from("player_profiles").select("referral_code").eq("user_id",user.user.id).maybeSingle(),
   supabase.from("referral_rewards").select("id",{count:"exact",head:true}).eq("inviter_user_id",user.user.id),
   supabase.from("wallet_accounts").select("referral_balance_paisa").eq("user_id",user.user.id).maybeSingle()
  ]);
  if(profile.error||rewards.error||wallet.error)setError(profile.error?.message||rewards.error?.message||wallet.error?.message||"Unable to load referral details.");
  setCode(profile.data?.referral_code??"");
  setCount(rewards.count??0);
  setReferralBalance(Number(wallet.data?.referral_balance_paisa??0));
  setLoading(false);
 },[]);
 useEffect(()=>{void load()},[load]);
 const invite=async()=>{
  if(!code)return;
  const message=language==="bn"?"BANGLAR TOURNAMENTS-এ যোগ দিয়ে Free Fire টুর্নামেন্ট খেলুন!\nরেফারেল কোড: "+code+"\nঅ্যাপ খুলুন: banglartournaments://register?ref="+code+"\nডাউনলোড: https://ffbd-tournaments.vercel.app/download":"Join BANGLAR TOURNAMENTS and play Free Fire tournaments!\nReferral Code: "+code+"\nOpen app: banglartournaments://register?ref="+code+"\nDownload: https://ffbd-tournaments.vercel.app/download";
  await Share.share({message});
 };
 const copy=async()=>{if(!code)return;await Clipboard.setStringAsync(code);setCopied(true)};
 return <Screen onRefresh={load}><BackLink/><Muted>COMMUNITY REWARDS</Muted><Heading>Invite Friends</Heading>{loading?<ActivityIndicator color={theme.accent}/>:<><Card><Muted>SUCCESSFUL INVITES</Muted><Heading>{count}</Heading><Muted>Every eligible friend is counted once after account creation.</Muted></Card><Card><Subheading>{language==="bn"?"আপনার রেফারেল কোড":"Your Referral Code"}</Subheading><View style={{flexDirection:"row",alignItems:"center",gap:10}}><Text selectable style={{color:"#fff",fontSize:22,fontWeight:"900",letterSpacing:2,flex:1}}>{code||"Generating..."}</Text><Button onPress={()=>void copy()}>{copied?"COPIED":"COPY CODE"}</Button></View><Button onPress={()=>void invite()}>{language==="bn"?"ইনভাইট লিংক শেয়ার করুন":"SHARE INVITE LINK"}</Button></Card><Card><Subheading>{language==="bn"?"রেফারেল রিওয়ার্ড":"Referral Rewards"}</Subheading><Heading>{money(referralBalance)}</Heading><Muted>{language==="bn"?"এই ব্যালেন্স আলাদা এবং উইথড্র করা যাবে না। অ্যাডমিন রিওয়ার্ডের পরিমাণ পরিবর্তন করতে পারবেন।":"This reward balance is separate and cannot be withdrawn. The admin can change the reward amount."}</Muted></Card></>}{error?<Text style={s.error}>{error}</Text>:null}</Screen>;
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

const s=StyleSheet.create({avatarPreview:{width:88,height:88,borderRadius:44,alignSelf:"center",backgroundColor:theme.backgroundAlt},leaderRow:{flexDirection:"row",alignItems:"center",gap:12},leaderAvatar:{width:48,height:48,borderRadius:24,backgroundColor:theme.backgroundAlt},leaderAvatarFallback:{width:48,height:48,borderRadius:24,backgroundColor:"rgba(255,92,0,.15)",alignItems:"center",justifyContent:"center"},leaderInitial:{color:theme.accent,fontSize:20,fontWeight:"900"},leaderCopy:{flex:1,gap:5},input:{minHeight:46,borderWidth:1,borderColor:theme.border,borderRadius:11,paddingHorizontal:13,color:"#fff",backgroundColor:"#0B1221"},error:{color:"#FCA5A5",fontSize:13},success:{color:"#86EFAC",fontSize:13},between:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8},status:{fontSize:10,fontWeight:"900"},prize:{color:theme.gold,fontSize:14,fontWeight:"900"},room:{padding:12,borderRadius:10,backgroundColor:"#0B1221",gap:6},roomText:{color:"#fff",fontSize:12,fontWeight:"800"},rule:{color:"#E2E8F0",fontSize:13,lineHeight:21,paddingVertical:4}});
