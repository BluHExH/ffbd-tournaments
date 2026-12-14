import {useCallback,useEffect,useState} from "react";
import {ActivityIndicator} from "react-native";
import {Card,Heading,Muted} from "@/components/UI";
import {TranslatedText as Text} from "@/components/TranslatedText";
import {Screen} from "@/components/Screen";
import {supabase} from "@/lib/supabase";
import {useLanguage} from "@/lib/i18n";

const money=(paisa:number)=>"৳"+(Number(paisa||0)/100).toLocaleString("en-BD",{minimumFractionDigits:2,maximumFractionDigits:2});
export default function Wallet(){
 const {language}=useLanguage();
 const [balance,setBalance]=useState(0);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const load=useCallback(async()=>{
  if(!supabase){setError("App connection is not configured.");setLoading(false);return}
  setLoading(true);setError("");
  const {data:user,error:userError}=await supabase.auth.getUser();
  if(userError||!user.user){setBalance(0);setError(language==="bn"?"ওয়ালেট দেখতে লগইন করুন।":"Sign in to view your wallet.");setLoading(false);return}
  const {data,error}=await supabase.from("wallet_accounts").select("balance_paisa").eq("user_id",user.user.id).maybeSingle();
  if(error)setError(error.message);
  setBalance(Number(data?.balance_paisa??0));
  setLoading(false);
 },[language]);
 useEffect(()=>{void load()},[load]);
 return <Screen onRefresh={load}>
  <Muted>{language==="bn"?"আপনার ওয়ালেট":"YOUR WALLET"}</Muted>
  <Heading>{language==="bn"?"মোট ব্যালেন্স":"My Wallet"}</Heading>
  <Card>
   <Muted>{language==="bn"?"সর্বমোট ব্যালেন্স":"TOTAL BALANCE"}</Muted>
   {loading?<ActivityIndicator/>:<Heading>{money(balance)}</Heading>}
   <Muted>{language==="bn"?"আপনার জমা, রেফারেল এবং জেতা সব অর্থ একসাথে দেখানো হচ্ছে। উত্তোলনযোগ্য অর্থ শুধু টুর্নামেন্ট জেতার টাকা।":"Your deposited, referral and tournament winnings are included in one total. Only verified tournament winnings can be withdrawn."}</Muted>
   <Text onPress={load} style={{color:"#FF5C00",fontWeight:"900",paddingTop:8}}>{language==="bn"?"ব্যালেন্স রিফ্রেশ করুন":"REFRESH BALANCE"}</Text>
  </Card>
  {error?<Text style={{color:"#FCA5A5"}}>{error}</Text>:null}
 </Screen>;
}
