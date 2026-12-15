import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import * as Clipboard from "expo-clipboard";
import {ActivityIndicator,AppState,ImageBackground,Linking,Pressable,ScrollView,Share,StyleSheet,TextInput,View} from "react-native";
import {useLocalSearchParams,router} from "expo-router";
import {Ionicons} from "@expo/vector-icons";
import {TranslatedText as Text} from "@/components/TranslatedText";
import {Screen} from "@/components/Screen";
import {Button,Card,Eyebrow,Heading,Muted,Subheading} from "@/components/UI";
import {supabase} from "@/lib/supabase";
import {theme} from "@/lib/theme";
import {BRAND} from "@/lib/brand";
import {useLanguage} from "@/lib/i18n";
type Tour={id:string;uid:string;slug:string;title:string;title_bn:string;description?:string;description_bn?:string;mode:string;entry_fee:number;prize_pool:number;slots:number;slots_filled:number;status:string;start_at:string;end_at:string|null;map:string;cover?:string};
type Participant={id:string;display_name:string;team_name?:string;game_uid?:string;slot_number?:number;status:string};
type Result={id:string;participant_name:string;team_name?:string;rank:number;kills:number;points:number;prize_amount?:number};
type Match={id:string;match_number:number;map:string;start_at?:string;status:string;notes?:string};
type RoomCredentials={room_id:string|null;room_password:string|null};
type Content={rules?:string[];rules_bn?:string[];banned_items?:string[];banned_items_bn?:string[];penalties?:{offense:Record<string,string>;action:Record<string,string>}[];placement_points?:{place:number;points:number}[];prizes?:{place:string;amount:number}[];schedule?:{match:number;map:string;time:string;status:string}[];organizer_note?:string;organizer_note_bn?:string;matches_description?:string;matches_description_bn?:string};
const tabs=["overview","rules","schedule","prizes","teams","results"] as const;type Tab=typeof tabs[number];
const rules=["All players must use their own Free Fire account. Account sharing is not allowed.","Join the custom room within the given time. Late join may lead to forfeit of that match.","Team names and in-game names must not contain offensive, political, or banned words.","Players must stay in the lobby until the match starts. Leaving early can result in a penalty.","Only registered players/slots may play. Substitutes need organizer approval.","Internet or device issues are the player's responsibility.","Screenshots or recordings may be requested for result verification.","Organizer decisions on disputes are final after evidence review.","Respect opponents and staff. Toxic behaviour may lead to a warning or ban.","Prize is paid only to the registered bKash / Nagad number after result confirmation."];
const rulesBn=["সব খেলোয়াড়কে নিজের Free Fire অ্যাকাউন্ট ব্যবহার করতে হবে। অ্যাকাউন্ট শেয়ার করা যাবে না।","নির্ধারিত সময়ের মধ্যে কাস্টম রুমে যোগ দিন। দেরি করলে ম্যাচ বাতিল হতে পারে।","দলের নাম বা ইন-গেম নাম আপত্তিকর, রাজনৈতিক বা নিষিদ্ধ শব্দযুক্ত হতে পারবে না।","ম্যাচ শুরু না হওয়া পর্যন্ত লবিতে থাকুন। আগে বের হলে পেনাল্টি হতে পারে।","শুধু নিবন্ধিত খেলোয়াড় বা স্লট খেলতে পারবে। বিকল্প খেলোয়াড়ের জন্য আয়োজকের অনুমতি লাগবে।","ইন্টারনেট বা ডিভাইসের সমস্যার দায়িত্ব খেলোয়াড়ের।","ফলাফল যাচাইয়ের জন্য স্ক্রিনশট বা রেকর্ডিং চাওয়া হতে পারে।","প্রমাণ যাচাইয়ের পর বিরোধের বিষয়ে আয়োজকের সিদ্ধান্ত চূড়ান্ত।","প্রতিপক্ষ ও স্টাফদের সম্মান করুন। অসদাচরণে সতর্কতা বা ব্যান হতে পারে।","ফলাফল নিশ্চিত হওয়ার পর নিবন্ধিত বিকাশ বা নগদ নম্বরে পুরস্কার দেওয়া হবে।"];
const banned=["Any hack, mod menu, aimbot, wallhack, or third-party cheat","Emulator unless the cup is marked Emulator-allowed","Teaming with another squad/solo in BR matches","Account boosting / rank boosting services","Ghosting or stream sniping","Intentionally disconnecting to avoid loss"];
const bannedBn=["হ্যাক, মড মেনু, এইমবট, ওয়ালহ্যাক বা থার্ড-পার্টি চিট","টুর্নামেন্টে অনুমতি না থাকলে এমুলেটর ব্যবহার","BR ম্যাচে অন্য স্কোয়াড বা সোলোর সঙ্গে গোপনে দলবদ্ধ হওয়া","অ্যাকাউন্ট বা র‍্যাঙ্ক বুস্টিং সার্ভিস","ঘোস্টিং বা স্ট্রিম স্নাইপিং","হার এড়াতে ইচ্ছাকৃতভাবে সংযোগ বিচ্ছিন্ন করা"];
const placement=[{place:1,points:12},{place:2,points:9},{place:3,points:8},{place:4,points:7},{place:5,points:6},{place:6,points:5},{place:7,points:4},{place:8,points:3},{place:9,points:2},{place:10,points:1},{place:11,points:0},{place:12,points:0}];
const money=(n:number)=>"৳"+Number(n||0).toLocaleString("en-BD");const date=(v?:string)=>v?new Date(v).toLocaleString("en-GB",{timeZone:"Asia/Dhaka",dateStyle:"medium",timeStyle:"short"}):"To be announced";
export default function TournamentDetail(){
 const {slug}=useLocalSearchParams<{slug:string}>();
 const {language}=useLanguage();
 const ui=language==="bn"?{top:"টুর্নামেন্টের বিস্তারিত",free:"ফ্রি",paid:"পেইড",prizePool:"প্রাইজ পুল",entryFee:"এন্ট্রি ফি",starts:"শুরু হবে",slotsFilled:"স্লট পূরণ",remaining:"বাকি",registerNow:"রেজিস্ট্রেশন করুন",full:"টুর্নামেন্ট পূর্ণ",closed:"রেজিস্ট্রেশন বন্ধ",registered:"আপনি রেজিস্টার করেছেন",paymentReview:"পেমেন্ট যাচাই হচ্ছে",complete:"রেজিস্ট্রেশন সম্পন্ন করুন",freeEntry:"ফ্রি এন্ট্রি",choosePayment:"ওয়ালেট বা মোবাইল পেমেন্ট বেছে নিন",payWallet:"ওয়ালেট থেকে পেমেন্ট",directPayment:"বিকাশ / নগদ / রকেট",sendEntry:"এন্ট্রি ফি পাঠান",notConfigured:"অ্যাডমিন এখনো সেট করেনি",sendExact:"এই অফিসিয়াল নম্বরে সঠিক এন্ট্রি ফি পাঠিয়ে প্রেরকের নম্বর ও ট্রানজেকশন আইডি দিন।",doNotSend:"এখনই টাকা পাঠাবেন না। অ্যাডমিনকে পেমেন্ট নম্বর সেট করতে হবে।",pending:"অ্যাডমিন যাচাই না করা পর্যন্ত সরাসরি পেমেন্ট অপেক্ষমাণ থাকবে।",playerName:"ইন-গেম প্লেয়ারের নাম",teamName:"দলের নাম",uid:"Free Fire UID",confirm:"নিশ্চিত করুন ও যোগ দিন",cancel:"বাতিল",overview:"সংক্ষিপ্ত বিবরণ",rules:"নিয়মাবলি",schedule:"সময়সূচি",prizes:"পুরস্কার",teams:"দল",results:"ফলাফল",format:"ফরম্যাট",teamSize:"দলের সদস্য",startTime:"শুরুর সময়",slots:"স্লট",matches:"ম্যাচ",rankPoints:"মোট পয়েন্টে র‍্যাঙ্ক নির্ধারিত হবে",room:"রুমের তথ্য",released:"অ্যাডমিন নিশ্চিত খেলোয়াড়দের রুমের তথ্য প্রকাশ করেছেন।",copyRoom:"রুম আইডি কপি",copiedRoom:"রুম আইডি কপি হয়েছে",copyPassword:"পাসওয়ার্ড কপি",copiedPassword:"পাসওয়ার্ড কপি হয়েছে",password:"পাসওয়ার্ড",roomWait:"রেজিস্ট্রেশন নিশ্চিত হলে এবং অ্যাডমিন প্রকাশ করলে রুম আইডি ও পাসওয়ার্ড দেখা যাবে।",roomUnlock:"ম্যাচ শুরুর ১০ মিনিট আগে অ্যাডমিন প্রকাশ করলে রুম আইডি ও পাসওয়ার্ড দেখা যাবে।",banned:"নিষিদ্ধ বিষয়",penalties:"শাস্তি",points:"পয়েন্ট সিস্টেম",perKill:"প্রতি কিলে +১ পয়েন্ট",matchSchedule:"ম্যাচের সময়সূচি",notPublished:"ম্যাচের সময়সূচি এখনো প্রকাশ করা হয়নি।",distribution:"পুরস্কার বণ্টন",totalPool:"মোট প্রাইজ পুল",paidVia:"যাচাইয়ের পর বিকাশ / নগদে প্রদান করা হবে।",registeredTeams:"নিবন্ধিত দল",registeredPlayers:"নিবন্ধিত খেলোয়াড় / দল",noTeams:"এখনো কোনো দল নিবন্ধন করেনি।",noResults:"এখনো কোনো ফলাফল প্রকাশ করা হয়নি।",resultsAfter:"টুর্নামেন্ট শেষ হলে এখানে ফলাফল দেখা যাবে।",browse:"আরও টুর্নামেন্ট দেখুন",support:"টেলিগ্রামে সাপোর্টে যোগাযোগ করুন",roomNotSet:"সেট করা হয়নি"}:{top:"TOURNAMENT DETAILS",free:"FREE",paid:"PAID",prizePool:"PRIZE POOL",entryFee:"ENTRY FEE",starts:"STARTS (BD)",slotsFilled:"slots filled",remaining:"remaining",registerNow:"REGISTER NOW",full:"TOURNAMENT FULL",closed:"REGISTRATION CLOSED",registered:"YOU ARE REGISTERED",paymentReview:"PAYMENT UNDER REVIEW",complete:"Complete your registration",freeEntry:"Free entry",choosePayment:"Choose wallet or direct mobile payment.",payWallet:"Pay from Wallet",directPayment:"Direct bKash / Nagad / Rocket",sendEntry:"Send entry fee to",notConfigured:"Not configured by admin yet",sendExact:"Send the exact entry fee to this official number, then enter the sender number and transaction ID below.",doNotSend:"Do not send money yet. The admin must configure this payment number in Website Settings.",pending:"Direct payments remain pending until an admin verifies the transaction.",playerName:"In-game player name",teamName:"Team name",uid:"Free Fire UID",confirm:"CONFIRM & JOIN TOURNAMENT",cancel:"CANCEL",overview:"Overview",rules:"Rules",schedule:"Schedule",prizes:"Prizes",teams:"Teams",results:"Results",format:"Format",teamSize:"Team size",startTime:"Start time",slots:"Slots",matches:"Matches",rankPoints:"Total points decide rank",room:"Room details",released:"Admin has released the room details for confirmed players.",copyRoom:"COPY ROOM ID",copiedRoom:"ROOM ID COPIED",copyPassword:"COPY PASSWORD",copiedPassword:"PASSWORD COPIED",password:"PASSWORD",roomWait:"Room ID and password will be available after your registration is confirmed and Admin releases them.",roomUnlock:"Room ID and password unlock 10 minutes before match start, once Admin releases them.",banned:"Banned",penalties:"Penalties",points:"Points system",perKill:"+1 point per kill",matchSchedule:"Match Schedule",notPublished:"Match schedule has not been published yet.",distribution:"Prize Distribution",totalPool:"Total pool",paidVia:"Paid via bKash / Nagad after verification.",registeredTeams:"Registered Teams",registeredPlayers:"registered players / teams",noTeams:"No teams registered yet.",noResults:"No results have been published yet.",resultsAfter:"Results will appear here after the tournament is completed.",browse:"BROWSE MORE TOURNAMENTS",support:"CONTACT SUPPORT ON TELEGRAM",roomNotSet:"Not set"};const [tour,setTour]=useState<Tour|null>(null);const [content,setContent]=useState<Content|null>(null);const [participants,setParticipants]=useState<Participant[]>([]);const [results,setResults]=useState<Result[]>([]);const [matches,setMatches]=useState<Match[]>([]);const [tab,setTab]=useState<Tab>("overview");const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [showRegister,setShowRegister]=useState(false);const [registering,setRegistering]=useState(false);const [registered,setRegistered]=useState(false);const [displayName,setDisplayName]=useState("");const [teamName,setTeamName]=useState("");const [gameUid,setGameUid]=useState("");const [paymentSource,setPaymentSource]=useState<"wallet"|"direct">("wallet");const [paymentMethod,setPaymentMethod]=useState("bKash");const [senderNumber,setSenderNumber]=useState("");const [transactionReference,setTransactionReference]=useState("");const [registrationStatus,setRegistrationStatus]=useState("confirmed");const [paymentAccounts,setPaymentAccounts]=useState<Record<string,string>>({bKash:"",Nagad:"",Rocket:""});const [roomCredentials,setRoomCredentials]=useState<RoomCredentials|null>(null);const [copiedRoomField,setCopiedRoomField]=useState<string|null>(null);
 const requestRef=useRef(0);const load=useCallback(async()=>{const request=++requestRef.current;setRoomCredentials(null);setRegistered(false);if(!supabase){setError("Supabase configuration is missing.");setLoading(false);return}const {data,error}=await supabase.from("tournaments").select("*").eq("slug",slug).eq("is_hidden",false).is("deleted_at",null).maybeSingle();if(request!==requestRef.current)return;if(error||!data){setError(error?.message||"Tournament not found.");setLoading(false);return}const now=Date.now();const expired=!!data.end_at&&new Date(data.end_at).getTime()<=now;const reopened=data.status==="ended"&&!!data.end_at&&new Date(data.end_at).getTime()>now;const effectiveStatus=expired?"ended":reopened?(new Date(data.start_at).getTime()<=now?"live":"upcoming"):data.status==="upcoming"&&new Date(data.start_at).getTime()<=now?"live":data.status;setTour({...data,status:effectiveStatus} as Tour);const [c,p,r,m,pay]=await Promise.all([supabase.from("tournament_content").select("*").eq("tournament_id",data.id).maybeSingle(),supabase.rpc("get_public_tournament_roster",{p_tournament_id:data.id}),supabase.rpc("get_public_tournament_results",{p_tournament_id:data.id}),supabase.from("tournament_matches").select("id,match_number,map,start_at,status,notes").eq("tournament_id",data.id).order("match_number",{ascending:true}),supabase.from("website_settings").select("key,value").in("key",["payment_bkash_number","payment_nagad_number","payment_rocket_number"])]);if(request!==requestRef.current)return;if(c.data)setContent(c.data as Content);setParticipants((p.data??[]) as Participant[]);setPaymentAccounts(Object.fromEntries((pay.data??[]).map(row=>[row.key==="payment_bkash_number"?"bKash":row.key==="payment_nagad_number"?"Nagad":"Rocket",row.value])));const {data:authData}=await supabase.auth.getUser();if(request!==requestRef.current)return;if(authData.user){const {data:mine}=await supabase.from("tournament_participants").select("id,display_name,team_name,game_uid,status").eq("tournament_id",data.id).eq("user_id",authData.user.id).in("status",["registered","confirmed"]).maybeSingle();setRegistered(Boolean(mine));if(mine){setRegistrationStatus(mine.status==="confirmed"?"confirmed":"pending");setDisplayName(mine.display_name);setTeamName(mine.team_name??"");setGameUid(mine.game_uid??"");if(mine.status==="confirmed"){const {data:roomData}=await supabase.rpc("get_my_tournament_room_credentials",{p_tournament_id:data.id});if(request===requestRef.current)setRoomCredentials((roomData?.[0] as RoomCredentials|undefined)??null)}}}setResults((r.data??[]) as Result[]);setMatches((m.data??[]) as Match[]);setLoading(false)},[slug]);useEffect(()=>{void load()},[load]);
 const copyRoomValue=async(value:string|null,label:string)=>{if(!value)return;try{await Clipboard.setStringAsync(value);setCopiedRoomField(label)}catch{setError("Could not copy "+label+". Please copy it manually.")}};
 const roomTournamentId=tour?.id;
 const roomTournamentStartAt=tour?.start_at;
 useEffect(()=>{
  const client=supabase;
  if(!client||!roomTournamentId||!roomTournamentStartAt||!registered||registrationStatus!=="confirmed"||roomCredentials)return;
  let active=true;
  let poll:ReturnType<typeof setInterval>|undefined;
  let unlockTimer:ReturnType<typeof setTimeout>|undefined;
  const startAt=new Date(roomTournamentStartAt).getTime();
  const unlockAt=startAt-10*60*1000;
  const expiresAt=startAt+6*60*60*1000;
  if(!Number.isFinite(startAt))return;
  const refresh=async()=>{
    if(!active||Date.now()>expiresAt)return;
    const {data,error}=await client.rpc("get_my_tournament_room_credentials",{p_tournament_id:roomTournamentId});
    if(!active||error)return;
    const credentials=(data?.[0] as RoomCredentials|undefined)??null;
    if(credentials){
      setRoomCredentials(credentials);
      if(poll)clearInterval(poll);
    }
  };
  const beginPolling=()=>{
    void refresh();
    if(!poll&&Date.now()<=expiresAt){
      poll=setInterval(()=>{
        if(Date.now()>expiresAt){
          if(poll)clearInterval(poll);
          return;
        }
        void refresh();
      },60000);
    }
  };
  if(Date.now()>=unlockAt)beginPolling();
  else unlockTimer=setTimeout(beginPolling,Math.max(0,unlockAt-Date.now()));
  const subscription=AppState.addEventListener("change",state=>{
    if(state==="active")void refresh();
  });
  return ()=>{
    active=false;
    if(unlockTimer)clearTimeout(unlockTimer);
    if(poll)clearInterval(poll);
    subscription.remove();
  };
 },[roomTournamentId,roomTournamentStartAt,registered,registrationStatus,roomCredentials]);
 const prizes=useMemo(()=>content?.prizes?.length?content.prizes:[{place:"1st",amount:Math.round((tour?.prize_pool||0)*.4)},{place:"2nd",amount:Math.round((tour?.prize_pool||0)*.25)},{place:"3rd",amount:Math.round((tour?.prize_pool||0)*.15)},{place:"4th",amount:Math.round((tour?.prize_pool||0)*.1)},{place:"MVP / Most kills",amount:Math.round((tour?.prize_pool||0)*.1)}],[content,tour]);
 if(loading)return <Screen onRefresh={load}><ActivityIndicator color={theme.accent}/><Muted>Loading tournament details…</Muted></Screen>;
 if(error||!tour)return <Screen><Heading>Tournament unavailable</Heading><Muted>{error}</Muted><Button onPress={()=>router.back()}>GO BACK</Button></Screen>;
 const slotsLeft=Math.max(0,tour.slots-tour.slots_filled);const full=slotsLeft===0;const closed=tour.status==="ended"||full;const schedule=matches.length?matches.map(m=>({match:m.match_number,map:m.map,time:m.start_at||"",status:m.status})):content?.schedule?.length?content.schedule:[1,2,3].map((n,i)=>({match:n,map:[tour.map,"Bermuda","Purgatory"][i],time:new Date(new Date(tour.start_at).getTime()+i*35*60000).toISOString(),status:i===0?"upcoming":"scheduled"}));
 const labels:Record<Tab,string>={overview:ui.overview,rules:ui.rules,schedule:ui.schedule,prizes:ui.prizes,teams:ui.teams,results:ui.results};
 const visibleRules=language==="bn"?(content?.rules_bn?.length?content.rules_bn:rulesBn):(content?.rules?.length?content.rules:rules);
 const visibleBanned=language==="bn"?(content?.banned_items_bn?.length?content.banned_items_bn:bannedBn):(content?.banned_items?.length?content.banned_items:banned);
 const share=()=>Share.share({message:tour.title+" — "+BRAND.name+" https://ff-bd-tournaments.vercel.app/tournaments/"+tour.slug});
 const openRegistration=async()=>{if(!supabase)return;const {data}=await supabase.auth.getUser();if(!data.user){router.push("/login");return}const {data:latest,error:latestError}=await supabase.from("tournaments").select("slots,slots_filled,status,start_at,end_at").eq("id",tour.id).maybeSingle();if(latestError||!latest){setError(latestError?.message||"Could not verify tournament availability.");return}const now=Date.now();const expired=!!latest.end_at&&new Date(latest.end_at).getTime()<=now;const reopened=latest.status==="ended"&&!!latest.end_at&&new Date(latest.end_at).getTime()>now;const effectiveStatus=expired?"ended":reopened?(new Date(latest.start_at).getTime()<=now?"live":"upcoming"):latest.status==="upcoming"&&new Date(latest.start_at).getTime()<=now?"live":latest.status;if(effectiveStatus==="ended"||latest.slots_filled>=latest.slots){setTour({...tour,end_at:latest.end_at,slots:latest.slots,slots_filled:latest.slots_filled,status:effectiveStatus});setError(latest.slots_filled>=latest.slots?"This tournament is full. No more registrations are available.":"Registration is closed for this tournament.");return}const {data:profile}=await supabase.from("player_profiles").select("username,game_uid").eq("user_id",data.user.id).maybeSingle();setDisplayName(profile?.username??data.user.email?.split("@")[0]??"");setGameUid(profile?.game_uid??"");setShowRegister(true)};
 const submitRegistration=async()=>{
  if(!supabase||!tour)return;
  setError("");

  if(displayName.trim().length<2){
    setError("Enter your in-game player name.");
    return;
  }

  setRegistering(true);
  let registrationError:string|null=null;

  if(tour.entry_fee>0&&paymentSource==="direct"){
    if(!paymentAccounts[paymentMethod]?.trim()){
      setRegistering(false);
      setError("The official receiving number for this payment method has not been configured. Please contact the admin.");
      return;
    }

    if(senderNumber.trim().length<8||transactionReference.trim().length<4){
      setRegistering(false);
      setError("Enter sender mobile number and transaction reference.");
      return;
    }

    const result=await supabase.rpc("submit_direct_tournament_payment",{
      p_tournament_id:tour.id,
      p_display_name:displayName.trim(),
      p_team_name:teamName.trim()||null,
      p_game_uid:gameUid.trim()||null,
      p_payment_method:paymentMethod,
      p_sender_number:senderNumber.trim(),
      p_transaction_reference:transactionReference.trim()
    });

    registrationError=result.error?.message??null;
  }else{
    const result=await supabase.rpc("register_for_tournament",{
      p_tournament_id:tour.id,
      p_display_name:displayName.trim(),
      p_team_name:teamName.trim()||null,
      p_game_uid:gameUid.trim()||null
    });

    registrationError=result.error?.message??null;
  }

  setRegistering(false);

  if(registrationError){
    setError(registrationError);
    return;
  }

  const finalStatus=paymentSource==="direct"&&tour.entry_fee>0?"registered":"confirmed";

  // The registration RPC succeeded. Keep the success state even if a
  // subsequent read fails; never fabricate a slot number or participant row.
  setRegistrationStatus(finalStatus);
  setRegistered(true);
  setShowRegister(false);
  setRoomCredentials(null);

  const {data:authData}=await supabase.auth.getUser();

  const [latestTourResult,latestRosterResult]=await Promise.all([
    supabase.from("tournaments")
      .select("*")
      .eq("id",tour.id)
      .maybeSingle(),
    supabase.rpc("get_public_tournament_roster",{p_tournament_id:tour.id})
  ]);

  if(latestTourResult.error||!latestTourResult.data||latestRosterResult.error){
    setError("Registration succeeded, but the latest tournament details could not be refreshed. Reopen this tournament to load the current slots and registration status.");
    return;
  }

  const latestTour=latestTourResult.data as Tour;
  const latestParticipants=(latestRosterResult.data??[]) as Participant[];

  setTour(latestTour);
  setParticipants(latestParticipants);

  const {data:mine}=authData.user?await supabase.from("tournament_participants").select("id,display_name,team_name,game_uid,status").eq("tournament_id",tour.id).eq("user_id",authData.user.id).in("status",["registered","confirmed"]).maybeSingle():{data:null};

  if(mine){
    setRegistered(true);
    setRegistrationStatus(mine.status==="confirmed"?"confirmed":"pending");
    setDisplayName(mine.display_name);
    setTeamName(mine.team_name??"");
    setGameUid(mine.game_uid??"");
  }

  if((mine?.status??finalStatus)==="confirmed"){
    const {data:roomData,error:roomError}=await supabase.rpc(
      "get_my_tournament_room_credentials",
      {p_tournament_id:tour.id}
    );

    if(!roomError){setRoomCredentials((roomData?.[0] as RoomCredentials|undefined)??null);}
  }
};

 return <Screen><View style={s.top}><Pressable onPress={()=>router.back()} style={s.back}><Ionicons name="arrow-back" size={21} color="#fff"/></Pressable><Text style={s.topTitle}>{ui.top}</Text><Pressable onPress={share} style={s.back}><Ionicons name="share-social-outline" size={20} color="#fff"/></Pressable></View>
 <ImageBackground source={{uri:tour.cover||BRAND.cover}} imageStyle={s.image} style={s.hero}><View style={s.shade}/><View style={s.heroContent}><View style={s.badges}><Text style={s.badge}>{tour.status.toUpperCase()}</Text><Text style={s.badge}>{tour.mode.toUpperCase()}</Text><Text style={s.badge}>{tour.map}</Text><Text style={s.badge}>{tour.entry_fee===0?ui.free:ui.paid}</Text></View><Eyebrow>{tour.uid}</Eyebrow><Text style={s.heroTitle}>{language==="bn"?(tour.title_bn||tour.title):tour.title}</Text>{language==="bn"?null:<Text style={s.heroTitleBn}>{tour.title_bn}</Text>}<View style={s.metrics}><View><Muted>{ui.prizePool}</Muted><Text style={s.prize}>{money(tour.prize_pool)}</Text></View><View><Muted>{ui.entryFee}</Muted><Text style={s.metricValue}>{tour.entry_fee===0?"FREE":money(tour.entry_fee)}</Text></View><View><Muted>{ui.starts}</Muted><Text style={s.metricValue}>{date(tour.start_at)}</Text></View></View><Muted>{tour.slots_filled}/{tour.slots} {ui.slotsFilled} · {slotsLeft} {ui.remaining}</Muted><View style={s.progress}><View style={{height:7,width:(Math.min(100,tour.slots?tour.slots_filled/tour.slots*100:0)+"%") as `${number}%`,backgroundColor:theme.accent,borderRadius:8}}/></View><Button disabled={closed||registered} onPress={openRegistration}>{full?ui.full:closed?ui.closed:registered?(registrationStatus==="confirmed"?ui.registered:ui.paymentReview):ui.registerNow}</Button></View></ImageBackground>
 {showRegister&&<Card><Subheading>{ui.complete}</Subheading><Muted>{tour.entry_fee===0?ui.freeEntry:ui.entryFee+": "+money(tour.entry_fee)+" · "+ui.choosePayment}</Muted>{tour.entry_fee>0&&<View style={s.paymentOptions}><Pressable onPress={()=>setPaymentSource("wallet")} style={[s.paymentOption,paymentSource==="wallet"&&s.paymentOptionActive]}><Text style={s.paymentOptionText}>{ui.payWallet}</Text></Pressable><Pressable onPress={()=>setPaymentSource("direct")} style={[s.paymentOption,paymentSource==="direct"&&s.paymentOptionActive]}><Text style={s.paymentOptionText}>{ui.directPayment}</Text></Pressable></View>}{tour.entry_fee>0&&paymentSource==="direct"&&<><View style={s.paymentOptions}>{["bKash","Nagad","Rocket"].map(method=><Pressable key={method} onPress={()=>setPaymentMethod(method)} style={[s.paymentOption,paymentMethod===method&&s.paymentOptionActive]}><Text style={s.paymentOptionText}>{method}</Text></Pressable>)}</View><Card><Subheading>{ui.sendEntry} {paymentMethod}</Subheading><Text style={s.paymentAccountNumber}>{paymentAccounts[paymentMethod]||ui.notConfigured}</Text><Muted>{paymentAccounts[paymentMethod]?ui.sendExact:ui.doNotSend}</Muted></Card><TextInput value={senderNumber} onChangeText={setSenderNumber} keyboardType="phone-pad" placeholder="Sender mobile number" placeholderTextColor={theme.muted} style={s.registerInput}/><TextInput value={transactionReference} onChangeText={setTransactionReference} autoCapitalize="characters" placeholder="Payment transaction ID" placeholderTextColor={theme.muted} style={s.registerInput}/><Muted>{ui.pending}</Muted></>}<TextInput value={displayName} onChangeText={setDisplayName} placeholder={ui.playerName} placeholderTextColor={theme.muted} style={s.registerInput}/>{tour.mode!=="Solo"?<TextInput value={teamName} onChangeText={setTeamName} placeholder={ui.teamName} placeholderTextColor={theme.muted} style={s.registerInput}/>:null}<TextInput value={gameUid} onChangeText={setGameUid} placeholder={ui.uid} placeholderTextColor={theme.muted} style={s.registerInput}/><Button loading={registering} disabled={tour.entry_fee>0&&paymentSource==="direct"&&!paymentAccounts[paymentMethod]?.trim()} onPress={submitRegistration}>{ui.confirm}</Button><Pressable onPress={()=>setShowRegister(false)}><Text style={s.link}>{ui.cancel}</Text></Pressable></Card>}\n <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tabScroll}>{tabs.map(key=><Pressable key={key} onPress={()=>setTab(key)} style={[s.tab,tab===key&&s.tabActive]}><Text style={[s.tabText,tab===key&&s.tabTextActive]}>{labels[key]}</Text></Pressable>)}</ScrollView>
 {tab==="overview"&&<View style={s.content}><Heading>{ui.overview}</Heading><Card><Text style={s.rowText}>{ui.format}: {tour.mode} Battle Royale · {tour.map}</Text><Text style={s.rowText}>{ui.teamSize}: {tour.mode==="Solo"?1:tour.mode==="Duo"?2:4}</Text><Text style={s.rowText}>{ui.startTime}: {date(tour.start_at)} (GMT+6)</Text><Text style={s.rowText}>{ui.slots}: {tour.slots_filled}/{tour.slots}</Text><Text style={s.rowText}>{ui.matches}: {matches.length||3} · {ui.rankPoints}</Text><Muted>{language==="bn"?(tour.description_bn||"টুর্নামেন্টে যোগ দিন এবং অন্য Free Fire খেলোয়াড়দের সঙ্গে ন্যায্যভাবে প্রতিযোগিতা করুন।"):(tour.description||"Join the tournament and compete fairly with other Free Fire players.")}</Muted><Muted>{language==="bn"?(content?.organizer_note_bn||"ম্যাচ শুরুর ১০ মিনিট আগে রুম আইডি প্রকাশ করা হবে। পেইড টুর্নামেন্টে পেমেন্ট নিশ্চিত হতে হবে। ন্যায্যভাবে খেলুন।"):(content?.organizer_note||"Room ID unlocks 10 minutes before start. Paid cups need payment confirmation. Play fair.")}</Muted></Card><Card><Subheading><Ionicons name="lock-closed" color={theme.accent}/> {ui.room}</Subheading>{registrationStatus==="confirmed"&&registered&&roomCredentials?(<><Muted>{ui.released}</Muted><Text style={s.locked}>ROOM ID:  {roomCredentials.room_id||ui.roomNotSet}</Text>{roomCredentials.room_id?<Pressable onPress={()=>void copyRoomValue(roomCredentials.room_id,"Room ID")}><Text style={s.link}>{copiedRoomField==="Room ID"?ui.copiedRoom:ui.copyRoom}</Text></Pressable>:null}<Text style={s.locked}>PASSWORD:  {roomCredentials.room_password||ui.roomNotSet}</Text>{roomCredentials.room_password?<Pressable onPress={()=>void copyRoomValue(roomCredentials.room_password,"Password")}><Text style={s.link}>{copiedRoomField==="Password"?ui.copiedPassword:ui.copyPassword}</Text></Pressable>:null}</>):registered&&registrationStatus!=="confirmed"?<Muted>{ui.roomWait}</Muted>:<Muted>{ui.roomUnlock}</Muted>}</Card></View>}
 {tab==="rules"&&<View style={s.content}><Heading>{ui.rules}</Heading><Card>{visibleRules.map((v,i)=><Text key={i} style={s.rowText}>{i+1}. {v}</Text>)}</Card><Heading>{ui.banned}</Heading><Card>{visibleBanned.map((v,i)=><Text key={i} style={s.banned}>✕  {v}</Text>)}</Card><Heading>{ui.penalties}</Heading><Card>{(content?.penalties||[]).map((v,i)=><Text key={i} style={s.rowText}>{language==="bn"?(v.offense.bn||v.offense.en):(v.offense.en||v.offense.bn)} — {language==="bn"?(v.action.bn||v.action.en):(v.action.en||v.action.bn)}</Text>)}</Card><Heading>{ui.points}</Heading><Card>{(content?.placement_points?.length?content.placement_points:placement).map(v=><Text key={v.place} style={s.rowText}>#{v.place}  ·  {v.points} points</Text>)}<Text style={s.prize}>{ui.perKill}</Text></Card></View>}
 {tab==="schedule"&&<View style={s.content}><Heading>{ui.matchSchedule}</Heading>{schedule.length?schedule.map(m=><Card key={m.match}><Subheading>Match {m.match} · {m.map}</Subheading><Muted>{date(m.time)} · {m.status}</Muted></Card>):<Card><Muted>{ui.notPublished}</Muted></Card>}</View>}
 {tab==="prizes"&&<View style={s.content}><Heading>{ui.distribution}</Heading><Muted>{ui.totalPool}: {money(tour.prize_pool)} · {ui.paidVia}</Muted>{prizes.map((p,i)=><Card key={i}><View style={s.between}><Subheading>{p.place}</Subheading><Text style={s.prize}>{money(p.amount)}</Text></View></Card>)}</View>}
 {tab==="teams"&&<View style={s.content}><Heading>{ui.registeredTeams}</Heading><Muted>{participants.length} {ui.registeredPlayers}</Muted>{participants.length?participants.map((p,i)=><Card key={p.id}><View style={s.between}><Subheading>{p.slot_number||i+1}. {p.team_name||p.display_name}</Subheading><Text style={s.status}>{p.status}</Text></View><Muted>{p.display_name}{p.game_uid?" · UID "+p.game_uid:""}</Muted></Card>):<Card><Muted>{ui.noTeams}</Muted></Card>}</View>}
 {tab==="results"&&<View style={s.content}><Heading>{ui.results}</Heading>{results.length?results.map(r=><Card key={r.id}><View style={s.between}><Subheading>#{r.rank} {r.team_name||r.participant_name}</Subheading><Text style={s.prize}>{r.points} pts</Text></View><Muted>{r.kills} kills · Prize {money(r.prize_amount||0)}</Muted></Card>):<Card><Muted>{tour.status!=="ended"?ui.resultsAfter:ui.noResults}</Muted></Card>}</View>}
 <View style={s.related}><Button onPress={()=>router.push("/(tabs)/tournaments")}>{ui.browse}</Button><Pressable onPress={()=>Linking.openURL(BRAND.social.telegram)}><Text style={s.link}>{ui.support}</Text></Pressable></View>
 </Screen>
}
const s=StyleSheet.create({paymentAccountNumber:{color:"#fff",fontSize:18,fontWeight:"900"},paymentOptions:{flexDirection:"row",flexWrap:"wrap",gap:7},paymentOption:{paddingHorizontal:11,paddingVertical:9,borderRadius:10,borderWidth:1,borderColor:theme.border,backgroundColor:"#0B1221"},paymentOptionActive:{borderColor:theme.accent,backgroundColor:"rgba(255,92,0,.12)"},paymentOptionText:{color:"#fff",fontSize:11,fontWeight:"800"},registerInput:{minHeight:46,borderWidth:1,borderColor:theme.border,borderRadius:11,paddingHorizontal:13,color:"#fff",backgroundColor:"#0B1221"},top:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},back:{width:40,height:40,borderRadius:12,backgroundColor:theme.surface,borderWidth:1,borderColor:theme.border,alignItems:"center",justifyContent:"center"},topTitle:{color:theme.muted,fontSize:10,fontWeight:"900",letterSpacing:1.4},hero:{minHeight:430,borderRadius:19,overflow:"hidden",backgroundColor:theme.backgroundAlt},image:{borderRadius:19},shade:{...StyleSheet.absoluteFillObject,backgroundColor:"rgba(5,11,22,.78)"},heroContent:{padding:17,gap:12},badges:{flexDirection:"row",flexWrap:"wrap",gap:6},badge:{color:"#fff",fontSize:9,fontWeight:"900",backgroundColor:"rgba(255,255,255,.15)",paddingHorizontal:9,paddingVertical:6,borderRadius:14,overflow:"hidden"},heroTitle:{color:"#fff",fontSize:27,fontWeight:"900"},heroTitleBn:{color:"#fff",fontSize:15,fontWeight:"700"},metrics:{flexDirection:"row",justifyContent:"space-between",gap:8},prize:{color:theme.gold,fontSize:17,fontWeight:"900"},metricValue:{color:"#fff",fontSize:12,fontWeight:"900",marginTop:4},progress:{height:7,borderRadius:8,backgroundColor:"rgba(255,255,255,.15)",overflow:"hidden"},tabScroll:{maxHeight:48,marginHorizontal:-2},tab:{paddingHorizontal:14,paddingVertical:12,borderRadius:10,marginRight:5},tabActive:{backgroundColor:theme.accent},tabText:{color:theme.muted,fontSize:12,fontWeight:"800"},tabTextActive:{color:"#fff"},content:{gap:12},rowText:{color:"#E2E8F0",fontSize:13,lineHeight:21},locked:{color:theme.muted,fontFamily:"monospace",padding:10,backgroundColor:"#0B1221",borderRadius:8},banned:{color:"#FCA5A5",fontSize:13,lineHeight:20},between:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8},status:{color:theme.green,fontSize:10,fontWeight:"900"},related:{gap:12,paddingVertical:10},link:{color:theme.accent,textAlign:"center",fontSize:11,fontWeight:"900"}});
