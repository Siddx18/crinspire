import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { hmac } from "https://deno.land/x/hmac@v2.0.1/mod.ts"

declare const Deno: any;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, user_id } = await req.json()
    const secret = Deno.env.get('RAZORPAY_KEY_SECRET') ?? ''

    // Verify Signature
    const generated_signature = hmac("sha256", secret, razorpay_order_id + "|" + razorpay_payment_id, "utf8", "hex").toString()

    if (generated_signature === razorpay_signature) {
      // Initialize Supabase Admin Client
      const supabaseAdmin = createClient(
        Deno.env.get('SUPABASE_URL') ?? '',
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
      )

      // Calculate Dates (Defaulting to 6 months for PRO_SAVER)
      const startDate = new Date();
      const expiryDate = new Date();
      expiryDate.setMonth(expiryDate.getMonth() + 6);

      // Update User Profile
      const { error } = await supabaseAdmin
        .from('profiles')
        .update({ 
            is_premium: true,
            subscription_start_date: startDate.toISOString(),
            subscription_expiry_date: expiryDate.toISOString()
        })
        .eq('id', user_id)

      if (error) throw error

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      })
    } else {
      throw new Error("Invalid signature")
    }

  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})