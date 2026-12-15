import {useCallback,useEffect,useState} from "react";
import * as ImagePicker from "expo-image-picker";
import {router} from "expo-router";
import {ActivityIndicator,Alert,Image,Linking,Pressable,Share,StyleSheet,TextInput,View} from "react-native";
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

function decodeBase64ToBytes(value:string):Uint8Array{
 const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
 const clean=value.replace(/[^A-Za-z0-9+/]/g,"");
 const output=new Uint8Array(Math.floor(clean.length*3/4));
 let out=0;
 for(let i=0;i<clean.length;i+=4){
  const a=alphabet.indexOf(clean[i]??"A");
  const b=alphabet.indexOf(clean[i+1]??"A");
  const c=alphabet.indexOf(clean[i+2]??"A");
  const d=alphabet.indexOf(clean[i+3]??"A");
  const n=(a<<18)|(b<<12)|((c<0?0:c)<<6)|(d<0?0:d);
  if(out<output.length)output[out++]=(n>>16)&255;
  if(out<output.length)output[out++]=(n>>8)&255;
  if(out<output.length)output[out++]=n&255;
 }
 return output;
}

export function PlayerProfileSection(){
 const {t}=useLanguage();
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [userId,setUserId]=useState("");const [email,setEmail]=useState("");const [username,setUsername]=useState("");const [phone,setPhone]=useState("");const [gameUid,setGameUid]=useState("");const [avatarUrl,setAvatarUrl]=useState("");const [newEmail,setNewEmail]=useState("");const [pendingEmail,setPendingEmail]=useState("");const [emailCode,setEmailCode]=useState("");const [emailCodeVisible,setEmailCodeVisible]=useState(false);const [emailVerificationStage,setEmailVerificationStage]=useState<"current"|"new">("current");const [currentPassword,setCurrentPassword]=useState("");const [newPassword,setNewPassword]=useState("");const [mfaVisible,setMfaVisible]=useState(false),[mfaCode,setMfaCode]=useState(""),[mfaFactorId,setMfaFactorId]=useState(""),[mfaChallengeId,setMfaChallengeId]=useState(""),[mfaFactorType,setMfaFactorType]=useState<"totp"|"phone">("totp"),[mfaPendingAction,setMfaPendingAction]=useState<"email"|"password"|null>(null);
 const load=useCallback(async()=>{
  if(!supabase){setLoading(false);setError("App connection is not configured.");return}
  setLoading(true);
  const {data,error}=await supabase.auth.getUser();
  if(error||!data.user){setError("Please sign in to edit your profile.");setLoading(false);return}
  setUserId(data.user.id);setEmail(data.user.email??"");setNewEmail(data.user.email??"");
  const [profile,privateProfile]=await Promise.all([
   supabase.from("player_profiles").select("username,game_uid,avatar_url").eq("user_id",data.user.id).maybeSingle(),
   supabase.from("player_private_profiles").select("phone_number").eq("user_id",data.user.id).maybeSingle()
  ]);
  if(profile.error||privateProfile.error)setError(profile.error?.message||privateProfile.error?.message||"Unable to load profile.");
  setUsername(profile.data?.username??"");setGameUid(profile.data?.game_uid??"");setAvatarUrl(profile.data?.avatar_url??"");setPhone(privateProfile.data?.phone_number??"");setLoading(false);
 },[]);
 useEffect(()=>{void load()},[load]);

 const saveProfile=async()=>{
  if(!supabase||!userId)return;
  setError("");setNotice("");
  if(username.trim().length<3){setError("Username must contain at least 3 characters.");return}
  setBusy(true);
  const [p,pp]=await Promise.all([
   supabase.from("player_profiles").update({username:username.trim(),game_uid:gameUid.trim()||null,avatar_url:avatarUrl.trim()||null,updated_at:new Date().toISOString()}).eq("user_id",userId),
   supabase.from("player_private_profiles").upsert({user_id:userId,phone_number:phone.trim()||null},{onConflict:"user_id"})
  ]);
  setBusy(false);
  if(p.error||pp.error){setError(p.error?.message||pp.error?.message||"Unable to save profile.");return}
  setNotice("Player profile updated.");
 };

 const chooseAvatar=async()=>{
  if(!supabase||!userId||busy)return;
  setError("");setNotice("");
  try{
   const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
   if(!permission.granted){setError("Allow photo library access to choose a profile photo.");return}
   const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],allowsEditing:true,aspect:[1,1],quality:0.85,base64:true});
   if(result.canceled||!result.assets[0])return;
   const asset=result.assets[0];
   if(!asset.base64){setError("Could not read the selected image. Please choose another photo.");return}
   if(asset.fileSize&&asset.fileSize>5*1024*1024){setError("Choose an image smaller than 5 MB.");return}
   setBusy(true);
   const mime=asset.mimeType??"image/jpeg";
   if(!["image/jpeg","image/png","image/webp"].includes(mime))throw new Error("Choose a JPG, PNG, or WEBP image.");
   const extension=mime==="image/png"?"png":mime==="image/webp"?"webp":"jpg";
   const path=userId+"/avatar-"+Date.now()+"."+extension;
   const bytes=decodeBase64ToBytes(asset.base64);
   const {error:uploadError}=await supabase.storage.from("player-avatars").upload(path,bytes,{upsert:false,contentType:mime,cacheControl:"3600"});
   if(uploadError)throw uploadError;
   const {data:publicData}=supabase.storage.from("player-avatars").getPublicUrl(path);
   const publicUrl=publicData.publicUrl;
   const {error:saveError}=await supabase.from("player_profiles").update({avatar_url:publicUrl,updated_at:new Date().toISOString()}).eq("user_id",userId);
   if(saveError){
    await supabase.storage.from("player-avatars").remove([path]);
    throw saveError;
   }
   setAvatarUrl(publicUrl);
   setNotice("Profile photo updated.");
  }catch(cause){setError(cause instanceof Error?cause.message:"Unable to upload profile photo.")}
  finally{setBusy(false)}
 };

 const beginSensitiveAction=async(action:"email"|"password")=>{
  if(!supabase)return false;
  const assurance=await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if(assurance.error)throw assurance.error;
  if(assurance.data.currentLevel==="aal2"||assurance.data.nextLevel!=="aal2")return true;
  const factors=await supabase.auth.mfa.listFactors();
  if(factors.error)throw factors.error;
  const factor=factors.data.totp.find(item=>item.status==="verified")??factors.data.phone.find(item=>item.status==="verified");
  if(!factor)throw new Error("Your account requires MFA, but no verified MFA method is available. Sign in again or contact support.");
  const challenge=await supabase.auth.mfa.challenge({factorId:factor.id});
  if(challenge.error)throw challenge.error;
  setMfaFactorId(factor.id);setMfaChallengeId(challenge.data.id);setMfaFactorType(factor.factor_type==="phone"?"phone":"totp");
  setMfaPendingAction(action);setMfaCode("");setMfaVisible(true);
  setNotice(factor.factor_type==="phone"?"A verification code was sent to your registered phone.":"Open your authenticator app and enter its current code.");
  return false;
 };

 const requestEmailChange=async()=>{
  if(!supabase||busy)return;
  const target=newEmail.trim().toLowerCase();
  if(!target||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)){setError("Enter a valid new email address.");return}
  if(target===email.toLowerCase()){setError("This is already your current email address.");return}
  setError("");setNotice("");setBusy(true);
  try{
   const {error}=await supabase.auth.reauthenticate();
   if(error)throw error;
   setPendingEmail(target);setEmailCode("");setEmailVerificationStage("current");setEmailCodeVisible(true);
   setNotice("An 8-digit verification code has been sent to your current email address: "+email+".");
  }catch(cause){setError(cause instanceof Error?cause.message:"Unable to send a verification code to your current email.")}
  finally{setBusy(false)}
 };

 const confirmEmailChange=async()=>{
  if(!supabase||!pendingEmail||busy)return;
  const token=emailCode.trim();
  if(!/^\d{8}$/.test(token)){setError("Enter the 8-digit verification code.");return}
  setError("");setNotice("");setBusy(true);
  try{
   if(emailVerificationStage==="current"){
    const {error}=await supabase.auth.updateUser({email:pendingEmail,nonce:token});
    if(error)throw error;
    setEmailCode("");setEmailVerificationStage("new");
    setNotice("Current email verified. A confirmation code has been sent to your new email address: "+pendingEmail+".");
    return;
   }
   const {data,error}=await supabase.auth.verifyOtp({email:pendingEmail,token,type:"email_change"});
   if(error)throw error;
   const confirmedEmail=data.user?.email??pendingEmail;
   setEmail(confirmedEmail);setNewEmail(confirmedEmail);setPendingEmail("");setEmailCode("");setEmailCodeVisible(false);setEmailVerificationStage("current");
   setNotice("Email address updated successfully.");
  }catch(cause){
   setError(cause instanceof Error?cause.message:"Unable to verify the email code. Please try again.");
  }finally{setBusy(false)}
 };

 const resendEmailCode=async()=>{
  if(!supabase||!pendingEmail||busy)return;
  setError("");setNotice("");setBusy(true);
  try{
   const {error}=emailVerificationStage==="current"
    ?await supabase.auth.reauthenticate()
    :await supabase.auth.resend({type:"email_change",email:pendingEmail});
   if(error)throw error;
   setEmailCode("");
   setNotice(emailVerificationStage==="current"
    ?"A new verification code has been sent to your current email address: "+email+"."
    :"A new confirmation code has been sent to "+pendingEmail+".");
  }catch(cause){setError(cause instanceof Error?cause.message:"Unable to resend the verification code.")}
  finally{setBusy(false)}
 };

 const savePassword=async()=>{
  if(!supabase||busy)return;
  if(!currentPassword){setError("Enter your current password.");return}
  if(newPassword.length<8){setError("New password must contain at least 8 characters.");return}
  if(newPassword===currentPassword){setError("Your new password must be different from the current password.");return}
  setError("");setNotice("");setBusy(true);
  try{
   const ready=await beginSensitiveAction("password");
   if(!ready)return;
   const {error:updateError}=await supabase.auth.updateUser({password:newPassword,current_password:currentPassword} as Parameters<typeof supabase.auth.updateUser>[0]);
   if(updateError)throw updateError;
   setCurrentPassword("");setNewPassword("");setNotice("Password updated successfully.");
  }catch(cause){setError(cause instanceof Error&&cause.message.includes("current_password")?"Current password is incorrect.":cause instanceof Error?cause.message:"Unable to update password.")}
  finally{setBusy(false)}
 };

 const verifyMfaAndContinue=async()=>{
  if(!supabase||busy||!mfaPendingAction)return;
  if(!/^\d{6}$/.test(mfaCode.trim())){setError("Enter the 6-digit authenticator code.");return}
  setError("");setNotice("");setBusy(true);
  try{
   const {error:verifyError}=await supabase.auth.mfa.verify({factorId:mfaFactorId,challengeId:mfaChallengeId,code:mfaCode.trim()});
   if(verifyError)throw verifyError;
   const action=mfaPendingAction;
   setMfaVisible(false);setMfaPendingAction(null);setMfaCode("");
   if(action==="email"){
    const target=newEmail.trim().toLowerCase();
    const {error}=await supabase.auth.updateUser({email:target});
    if(error)throw error;
    setPendingEmail(target);setEmailCode("");setEmailCodeVisible(true);
    setNotice("MFA verified. A verification code has been sent to "+target+".");
   }else{
    const {error}=await supabase.auth.updateUser({password:newPassword,current_password:currentPassword} as Parameters<typeof supabase.auth.updateUser>[0]);
    if(error)throw error;
    setCurrentPassword("");setNewPassword("");setNotice("MFA verified. Password updated successfully.");
   }
  }catch(cause){setError(cause instanceof Error?cause.message:"MFA verification failed.")}
  finally{setBusy(false)}
 };

 const resendMfaChallenge=async()=>{
  if(!supabase||!mfaFactorId||busy)return;
  setError("");setNotice("");setBusy(true);
  try{
   const {data,error}=await supabase.auth.mfa.challenge({factorId:mfaFactorId});
   if(error)throw error;
   setMfaChallengeId(data.id);setMfaCode("");setNotice(mfaFactorType==="phone"?"A new MFA code was sent.":"Enter the latest code from your authenticator app.");
  }catch(cause){setError(cause instanceof Error?cause.message:"Unable to start a new MFA challenge.")}
  finally{setBusy(false)}
 };

 return <Screen onRefresh={load}><BackLink/><Muted>PLAYER ACCOUNT</Muted><Heading>My Profile</Heading>{loading?<ActivityIndicator color={theme.accent}/>:<>
  <Card>
   <Subheading>Personal details</Subheading><Muted>Signed in as {email}</Muted>
   <TextInput style={s.input} value={username} onChangeText={setUsername} placeholder={t("profile.usernamePlaceholder")} placeholderTextColor={theme.muted}/>
   <TextInput style={s.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder={t("profile.phonePlaceholder")} placeholderTextColor={theme.muted}/>
   <TextInput style={s.input} value={gameUid} onChangeText={setGameUid} placeholder={t("profile.uidPlaceholder")} placeholderTextColor={theme.muted}/>
   {avatarUrl?<Image source={{uri:avatarUrl}} style={s.avatarPreview}/>:<View style={s.avatarPlaceholder}><Ionicons name="person-circle-outline" size={54} color={theme.muted}/><Muted>No profile photo selected</Muted></View>}
   <Button loading={busy} onPress={chooseAvatar}>CHOOSE PROFILE PHOTO</Button>
   <Button loading={busy} onPress={saveProfile}>SAVE PROFILE</Button>
  </Card>
  <Card>
   <Subheading>Change email</Subheading>
   <Muted>Current email: {email}</Muted>
   <TextInput style={s.input} value={newEmail} onChangeText={setNewEmail} editable={!emailCodeVisible} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" placeholder={t("auth.newEmailPlaceholder")} placeholderTextColor={theme.muted}/>
   {!emailCodeVisible?<Button loading={busy} onPress={requestEmailChange}>SEND VERIFICATION CODE</Button>:<>
    <Muted>{emailVerificationStage==="current"?"Enter the 8-digit code sent to your current email address: "+email:"Enter the 8-digit confirmation code sent to "+pendingEmail}</Muted>
    <TextInput style={s.input} value={emailCode} onChangeText={value=>setEmailCode(value.replace(/\D/g,"").slice(0,8))} keyboardType="number-pad" maxLength={8} autoComplete="one-time-code" textContentType="oneTimeCode" placeholder="ENTER 8-DIGIT CODE" placeholderTextColor={theme.muted}/>
    <Button loading={busy} onPress={confirmEmailChange}>{emailVerificationStage==="current"?"VERIFY CURRENT EMAIL":"CONFIRM NEW EMAIL"}</Button>
    <Button loading={busy} onPress={resendEmailCode}>RESEND CODE</Button>
   </>}
  </Card>
  {mfaVisible?<Card>
   <Subheading>Additional security verification</Subheading>
   <Muted>{mfaFactorType==="phone"?"Enter the 6-digit code sent to your registered phone.":"Enter the current 6-digit code from your authenticator app."}</Muted>
   <TextInput style={s.input} value={mfaCode} onChangeText={value=>setMfaCode(value.replace(/\D/g,"").slice(0,6))} keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" textContentType="oneTimeCode" placeholder="ENTER MFA CODE" placeholderTextColor={theme.muted}/>
   <Button loading={busy} onPress={verifyMfaAndContinue}>VERIFY & CONTINUE</Button>
   <Button loading={busy} onPress={resendMfaChallenge}>SEND NEW CODE</Button>
  </Card>:null}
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
 const load=useCallback(async()=>{if(!supabase){setLoading(false);return}const {data:user}=await supabase.auth.getUser();if(!user.user){setError(translate("match.signIn"));setLoading(false);return}const {data,error}=await supabase.from("tournament_participants").select("id,tournament_id,display_name,team_name,game_uid,status,created_at,tournaments(title,slug,status,start_at)").eq("user_id",user.user.id).order("created_at",{ascending:false});if(error)setError(error.message);setRows((data??[]) as unknown as MatchRow[]);setLoading(false)},[translate]);
 useEffect(()=>{void load()},[load]);
 const reveal=async(id:string)=>{if(!supabase)return;setError("");const {data,error}=await supabase.rpc("get_my_tournament_room",{p_tournament_id:id});if(error){setError(error.message);return}const row=Array.isArray(data)?data[0]:data;setRooms(v=>({...v,[id]:row??{room_id:null,room_password:null}}))};
 const now=Date.now();
 return <Screen onRefresh={load}><Muted>{translate("match.center").toUpperCase()}</Muted><Heading>{translate("match.title")}</Heading>{loading?<ActivityIndicator color={theme.accent}/>:rows.length?rows.map(row=>{const t=row.tournaments;const ended=!!t&&t.status==="ended";const live=!!t&&!ended&&(t.status==="live"||(t.status==="upcoming"&&new Date(t.start_at).getTime()<=now));const upcoming=!!t&&!ended&&t.status==="upcoming"&&new Date(t.start_at).getTime()>now;return <Card key={row.id}><View style={s.between}><Subheading>{t?.title??"Tournament"}</Subheading><Text style={[s.status,{color:statusColor(ended?"ended":live?"live":row.status)}]}>{ended?"ENDED":live?"LIVE":upcoming?"UPCOMING":row.status.toUpperCase()}</Text></View><Muted>{row.display_name}{row.team_name?" · "+row.team_name:""}{row.game_uid?" · UID "+row.game_uid:""}</Muted><Muted>Start: {t?date(t.start_at):"Schedule pending"}</Muted>{t?<Button onPress={()=>void reveal(row.tournament_id)}>{translate("match.viewRoom")}</Button>:null}{rooms[row.tournament_id]?<View style={s.room}><Text style={s.roomText}>Room ID: {rooms[row.tournament_id].room_id||"Not published"}</Text>{rooms[row.tournament_id].room_id?<CopyButton compact value={rooms[row.tournament_id].room_id ?? ""} label="COPY ROOM ID" copiedLabel="COPIED" onError={()=>setError("Could not copy room details.")}/>:null}<Text style={s.roomText}>Password: {rooms[row.tournament_id].room_password||"Not published"}</Text>{rooms[row.tournament_id].room_password?<CopyButton compact value={rooms[row.tournament_id].room_password ?? ""} label="COPY PASSWORD" copiedLabel="COPIED" onError={()=>setError("Could not copy room details.")}/>:null}</View>:null}</Card>}) : <Card><Muted>{translate("match.empty")}</Muted></Card>}{error?<Text style={s.error}>{error}</Text>:null}</Screen>;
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
 const [loading,setLoading]=useState(true),[error,setError]=useState(""),[code,setCode]=useState(""),[count,setCount]=useState(0);
 const load=useCallback(async()=>{
  if(!supabase){setLoading(false);setError("App connection is not configured.");return}
  const {data:user}=await supabase.auth.getUser();
  if(!user.user){setError("Sign in to invite friends.");setLoading(false);return}
  const [profile,rewards]=await Promise.all([
   supabase.from("player_profiles").select("referral_code").eq("user_id",user.user.id).maybeSingle(),
   supabase.from("referral_rewards").select("id",{count:"exact",head:true}).eq("inviter_user_id",user.user.id)
  ]);
  if(profile.error||rewards.error)setError(profile.error?.message||rewards.error?.message||"Unable to load referral details.");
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
 return <Screen onRefresh={load}><BackLink/><Muted>COMMUNITY REWARDS</Muted><Heading>Invite Friends</Heading>{loading?<ActivityIndicator color={theme.accent}/>:<><Card><Muted>SUCCESSFUL INVITES</Muted><Heading>{count}</Heading><Muted>Every eligible friend is counted once after account creation.</Muted></Card><Card><Subheading>{language==="bn"?"আপনার রেফারেল কোড":"Your Referral Code"}</Subheading><View style={{flexDirection:"row",alignItems:"center",gap:10}}><Text selectable style={{color:"#fff",fontSize:22,fontWeight:"900",letterSpacing:2,flex:1}}>{code||"Generating..."}</Text><CopyButton value={code} label="COPY CODE" copiedLabel="COPIED"/></View><Button onPress={()=>void invite()}>{language==="bn"?"ইনভাইট লিংক শেয়ার করুন":"SHARE INVITE LINK"}</Button></Card><Card><Muted>{language==="bn"?"রেফারেল থেকে পাওয়া পুরস্কার আপনার মোট ওয়ালেট ব্যালেন্সে যোগ হবে। এই টাকা সরাসরি তোলা যাবে না; টুর্নামেন্টে ব্যবহার করে জিতলে জেতার টাকা হিসেবে উত্তোলন করা যাবে।":"Referral rewards are included in your total wallet balance. They cannot be withdrawn directly; spend them on a tournament and win to make the resulting winnings withdrawable."}</Muted></Card></>}{error?<Text style={s.error}>{error}</Text>:null}</Screen>;
}


type WalletRequestRow={id:string;amount_paisa:number;payment_method:string;status:string;created_at:string};
type WalletMethod="bKash"|"Nagad"|"Rocket";
const walletMethods:WalletMethod[]=["bKash","Nagad","Rocket"];
function WalletMethodPicker({value,onChange}:{value:WalletMethod;onChange:(value:WalletMethod)=>void}){
 return <View style={{flexDirection:"row",gap:8}}>{walletMethods.map(method=><Pressable key={method} onPress={()=>onChange(method)} style={{flex:1,padding:11,borderRadius:10,alignItems:"center",borderWidth:1,borderColor:value===method?theme.accent:theme.border,backgroundColor:value===method?"rgba(255,92,0,.14)":"#0B1221"}}><Text style={{color:value===method?theme.accent:theme.muted,fontWeight:"800"}}>{method}</Text></Pressable>)}</View>;
}
const walletStatusLabel=(status:string)=>status==="approved"||status==="confirmed"||status==="completed"?"CONFIRMED":status==="rejected"||status==="failed"||status==="cancelled"?"REJECTED":"PENDING";

export function AddMoneySection(){
 const {language}=useLanguage();
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [amount,setAmount]=useState(""),[sender,setSender]=useState(""),[reference,setReference]=useState("");
 const [method,setMethod]=useState<WalletMethod>("bKash"),[accounts,setAccounts]=useState<Record<WalletMethod,string>>({bKash:"",Nagad:"",Rocket:""});
 const [requests,setRequests]=useState<WalletRequestRow[]>([]);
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
      Alert.alert(language==="bn"?"টাকা যোগ সফল হয়েছে":"Add Money Successful",language==="bn"?"আপনার ওয়ালেটে টাকা যোগ করা হয়েছে।":"Your wallet has been credited successfully.");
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
 </Screen>;
}

export function WithdrawSection(){
 const {language}=useLanguage();
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [available,setAvailable]=useState(0),[amount,setAmount]=useState(""),[recipient,setRecipient]=useState(""),[method,setMethod]=useState<WalletMethod>("bKash"),[requests,setRequests]=useState<WalletRequestRow[]>([]);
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
      Alert.alert(language==="bn"?"Withdraw সফল হয়েছে":"Withdrawal Successful",language==="bn"?"আপনার Withdraw অনুরোধ অনুমোদিত হয়েছে।":"Your withdrawal request has been approved.");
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
   <TextInput style={s.input} value={recipient} onChangeText={setRecipient} keyboardType="phone-pad" placeholder="bKash / Nagad / Rocket number" placeholderTextColor={theme.muted}/>
   <Button loading={busy} disabled={available<10000} onPress={()=>void submit()}>{language==="bn"?"উইথড্র অনুরোধ পাঠান":"REQUEST WITHDRAWAL"}</Button>
  </Card>
  {error?<Text style={s.error}>{error}</Text>:null}{notice?<Text style={s.success}>{notice}</Text>:null}
  <Card><Subheading>{language==="bn"?"উইথড্র স্ট্যাটাস":"WITHDRAWAL STATUS"}</Subheading>{loading?<ActivityIndicator color={theme.accent}/>:requests.length?requests.map(row=><View key={row.id} style={s.historyRow}><View style={s.historyCopy}><Text style={s.historyTitle}>{row.payment_method} · {money(row.amount_paisa)}</Text><Text style={s.date}>{date(row.created_at)}</Text></View><Text style={[s.status,{color:statusColor(row.status)}]}>{walletStatusLabel(row.status)}</Text></View>):<Muted>{language==="bn"?"এখনো কোনো উইথড্র অনুরোধ নেই।":"No withdrawal requests yet."}</Muted>}</Card>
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

const s=StyleSheet.create({avatarPlaceholder:{minHeight:112,alignItems:"center",justifyContent:"center",gap:5},avatarPreview:{width:88,height:88,borderRadius:44,alignSelf:"center",backgroundColor:theme.backgroundAlt},leaderRow:{flexDirection:"row",alignItems:"center",gap:12},leaderAvatar:{width:48,height:48,borderRadius:24,backgroundColor:theme.backgroundAlt},leaderAvatarFallback:{width:48,height:48,borderRadius:24,backgroundColor:"rgba(255,92,0,.15)",alignItems:"center",justifyContent:"center"},leaderInitial:{color:theme.accent,fontSize:20,fontWeight:"900"},leaderCopy:{flex:1,gap:5},input:{minHeight:46,borderWidth:1,borderColor:theme.border,borderRadius:11,paddingHorizontal:13,color:"#fff",backgroundColor:"#0B1221"},error:{color:"#FCA5A5",fontSize:13},success:{color:"#86EFAC",fontSize:13},between:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8},status:{fontSize:10,fontWeight:"900"},historyRow:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12,paddingVertical:11,borderBottomWidth:1,borderBottomColor:theme.border},historyCopy:{flex:1,gap:4},historyTitle:{color:"#fff",fontSize:12,fontWeight:"800"},date:{color:theme.muted,fontSize:10},prize:{color:theme.gold,fontSize:14,fontWeight:"900"},room:{padding:12,borderRadius:10,backgroundColor:"#0B1221",gap:6},roomText:{color:"#fff",fontSize:12,fontWeight:"800"},rule:{color:"#E2E8F0",fontSize:13,lineHeight:21,paddingVertical:4}});
